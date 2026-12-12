import test from "node:test";
import assert from "node:assert/strict";
import {visibleDeadline,waitForReturn,recoveryKind,createScreenKeeper,rememberRun,pendingRun,runStage} from "../dist/background.mjs";

class Page extends EventTarget{
  hidden=false;
  visibility(hidden){
    this.hidden=hidden;
    this.dispatchEvent(new Event("visibilitychange"));
  }
}
test("no false timeout during hiding, system freeze, or page cache",t=>{
  t.mock.timers.enable({apis:["setTimeout"]});
  let calls=0;
  const doc=new Page(),win=new EventTarget();
  const guard=visibleDeadline(120,()=>calls++,doc,win);
  const tick=n=>t.mock.timers.tick(n);
  tick(100);doc.visibility(true);tick(90000);
  guard.reset();tick(300);doc.visibility(false);tick(110);
  doc.dispatchEvent(new Event("freeze"));tick(90000);
  doc.dispatchEvent(new Event("resume"));tick(110);
  win.dispatchEvent(new Event("pagehide"));tick(90000);
  win.dispatchEvent(new Event("pageshow"));tick(110);
  assert.equal(calls,0);
  tick(10);assert.equal(calls,1);
  guard.dispose();doc.visibility(false);tick(500);assert.equal(calls,1);
});
test("hidden native decoding can retry when visible or stop on a manual pause",async()=>{
  const doc=new Page(),ac=new AbortController();
  doc.visibility(true);
  let ready=false;
  const returnTask=waitForReturn(ac.signal,doc).then(()=>ready=true);
  await Promise.resolve();assert.equal(ready,false);
  doc.visibility(false);await returnTask;assert.equal(ready,true);
  doc.visibility(true);
  const abort=waitForReturn(ac.signal,doc);ac.abort();
  await assert.rejects(abort,{name:"AbortError"});
});
test("reopen at OCR without a source, request original for audio or more frames",()=>{
  const job={key:"lesson.mp4",frames:65,options:{speech:false},ocrDone:31};
  assert.equal(recoveryKind(job,65),"stored");
  assert.equal(recoveryKind(job,66),"file");
  job.options.speech=true;assert.equal(recoveryKind(job,65),"file");
  job.speechDone=true;assert.equal(recoveryKind(job,65),"stored");
  job.key="demo-1";assert.equal(recoveryKind(job,66),"demo");
  job.complete=true;assert.equal(recoveryKind(job,65),"ready");
});
test("manual pause clears tab bookmark and blocked sessionStorage does not break extraction",()=>{
  const values=new Map();
  globalThis.sessionStorage={setItem:(k,v)=>values.set(k,v),getItem:k=>values.get(k)||null,removeItem:k=>values.delete(k)};
  try{
    rememberRun("job-A");assert.equal(pendingRun(),"job-A");
    rememberRun(null);assert.equal(pendingRun(),null);assert.equal(values.size,0);
  }finally{delete globalThis.sessionStorage;}
  rememberRun("job-B");assert.equal(pendingRun(),null);
});
test("screen lock stops on hide and completion, and handles a late grant",async()=>{
  const locks=[],states=[];
  class Lock extends EventTarget{
    released=false;
    async release(){this.released=true;this.dispatchEvent(new Event("release"));}
  }
  const change=createScreenKeeper({request:async type=>{
    assert.equal(type,"screen");const item=new Lock();locks.push(item);return item;
  }},state=>states.push(state));
  await change(true);await change(true);assert.equal(locks.length,1);
  await change(false);assert.ok(locks[0].released);
  await change(true);assert.equal(locks.length,2);
  await change(false);assert.ok(locks[1].released);
  const grant=change(true);await change(false);await grant;
  assert.ok(locks[2].released);assert.equal(states.at(-1),"off");
  const denied=createScreenKeeper({request:async()=>{throw Error("refused");}},s=>states.push(s));
  await denied(true);assert.equal(states.at(-1),"unavailable");
});
test("worker checkpoints progress while document is hidden without a UI acknowledgement",async t=>{
  t.mock.timers.enable({apis:["setTimeout"]});
  const doc=new Page(),ac=new AbortController(),seen=[];
  let active;
  globalThis.document=doc;
  globalThis.Worker=class {
    constructor(){active=this;}
    postMessage(payload){this.start=payload;}
    terminate(){this.stopped=true;}
  };
  try{
    const pending=runStage("capture",{id:"lesson"},{signal:ac.signal,progress:d=>seen.push(d.n)});
    assert.equal(active.start.id,"lesson");
    doc.visibility(true);t.mock.timers.tick(900000);
    for(let n=1;n<=321;n++)active.onmessage({data:{type:"progress",n}});
    active.onmessage({data:{type:"done",result:321}});
    assert.equal(await pending,321);assert.equal(seen.length,321);assert.ok(active.stopped);
    const next=runStage("ocr",{id:"lesson"},{signal:ac.signal});
    ac.abort();await assert.rejects(next,{name:"AbortError"});assert.ok(active.stopped);
  }finally{delete globalThis.Worker;delete globalThis.document;}
});
