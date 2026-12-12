import {test} from "node:test";
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {readFileSync} from "node:fs";
import {packageLesson,lessonPlan} from "../dist/chatgpt-export.mjs";
import {lessonZip} from "../dist/lesson-zip.mjs";
const JSZip=createRequire(import.meta.url)("../dist/vendor/jszip.js");
const jpeg=readFileSync(new URL("../dist/media/poster.jpg",import.meta.url));
const unpack=async out=>JSZip.loadAsync(await out.blob.arrayBuffer(),{checkCRC32:true});
const json=async(zip,path)=>JSON.parse(await zip.file(path).async("string"));
const srt=lines=>lines.map(x=>x.text).join("\n"); // real timestamps checked in the browser
function session(duration=320,blob=new Blob([jpeg])){
  const job={id:"coverage-v2|test",name:"Урок 65.mp4",duration,frames:duration+1,complete:true,options:{interval:1,ocr:true,speech:true},
    captions:2,voice:1,ocrDone:duration+1,speechDone:true,visualTimeline:{complete:true},
    research:{segments:[{captions:[{text:"obsolete"}]}]},
    localDraft:{candidates:[{id:"draft-1",artifacts:{"pattern-A4.pdf":new Uint8Array([1,2,255]),"studio.json":"{}"}}]}};
  const plan=lessonPlan(job);
  const frames=Array.from({length:plan.count},(_,n)=>({n,t:plan.at(n),actualTime:plan.at(n),w:960,h:540,blob}));
  const tracks={captions:[{n:0,start:0,end:13,text:"crosses boundary"},{n:1,start:duration-.1,end:duration,text:"Ручная правка"}],
    voice:[{n:0,start:duration-1,end:duration,text:"Last spoken words"}]};
  const read=async(type,id,from,to)=>{
    assert.equal(id,job.id);
    if(type!=="frames")return tracks[type];
    assert.ok(to-from<32);
    return frames.filter(f=>f.n>=from&&f.n<=to);
  };
  return {job,frames,tracks,options:{read,srt}};
}

test("321 images, 27 consecutive segments, latest edits, speech, draft files, final 100 ms",async()=>{
  const {job,options}=session();
  const result=await packageLesson(job,options),z=await unpack(result);
  assert.equal(result.name,"Урок-65-ChatGPT.zip");
  const m=await json(z,"lesson.json"),e=await json(z,"lesson-evidence.json");
  assert.equal(e.segments.length,27);assert.equal(m.frames.length,321);
  assert.deepEqual(m.range,[0,320]);assert.equal(e.frames.at(-1).time,319.9);
  assert.equal(e.segments.at(-1).end,320);assert.equal(e.segments.at(-1).captions[0].text,"Ручная правка");
  assert.equal(e.segments.at(-1).speech[0].text,"Last spoken words");
  assert.equal(e.segments[1].captions[0].text,"crosses boundary");
  assert.equal(z.file(/^frames\/.+jpg$/).length,321);assert.equal(z.file(/^segments\/.+json$/).length,27);
  let n=0,t=0;
  for(const seg of m.segments){
    const s=await json(z,seg.path);assert.equal(t,s.start);t=s.end;
    for(const f of s.frames){
      assert.equal(f.n,n);assert.equal(f.archivePart,1);assert.equal(f.path,m.frames[n++].path);assert.ok(z.file(f.path));
    }
  }
  assert.equal(n,321);assert.equal(t,320);
  assert.deepEqual(await z.file(e.frames.at(-1).path).async("nodebuffer"),jpeg);
  assert.match(await z.file("captions.txt").async("string"),/Ручная правка/);
  assert.match(await z.file("speech.srt").async("string"),/Last spoken words/);
  assert.match(await z.file("START-HERE.md").async("string"),/321 JPEG и 27/);
  const draft=await json(z,m.atlas);
  for(const path of draft.candidates[0].files)assert.ok(z.file(path));
  assert.deepEqual(await z.file("atlas/draft-1/pattern-A4.pdf").async("uint8array"),new Uint8Array([1,2,255]));
});
test("no partial success for gaps, unprocessed text, bad timing or cancellation",async()=>{
  for(const damage of [
    ({frames})=>frames.splice(4,1),({frames})=>frames.at(-1).actualTime=0,
    ({job})=>job.ocrDone--,({job})=>job.speechDone=false,({job})=>job.frames--,
    ({tracks})=>tracks.captions.pop(),({options})=>options.signal=AbortSignal.abort()
  ]){
    const s=session(14);damage(s);await assert.rejects(packageLesson(s.job,s.options));
  }
});
test("legacy saved sessions preserve their original schedule",async()=>{
  const s=session(18);const j=s.job;
  delete j.ocrDone;delete j.research;delete j.speechDone;j.id="legacy";j.frames=18;
  s.frames.pop();for(const f of s.frames)delete f.actualTime;
  const z=await unpack(await packageLesson(j,s.options));
  const m=await json(z,"lesson.json");
  assert.equal(m.frames.length,18);assert.equal(m.frames.at(-1).end,18);assert.ok(m.coverage.legacy);
});
test("single ZIP above 512 frames and 64 MiB without truncation",async()=>{
  const {job,options}=session(524,new Blob([jpeg,Buffer.alloc(128*1024-jpeg.length)]));
  const out=await packageLesson(job,options);
  assert.ok(out.blob.size>64*1024*1024);
  const z=await unpack(out);
  assert.equal(z.file(/^frames\/.+jpg$/).length,525);
  assert.equal((await json(z,"lesson.json")).frames.at(-1).end,524);
});
test("reject paths outside archive and duplicate members",async()=>{
  const z=lessonZip();await z.add("safe.txt","ok");
  for(const path of ["../escaped","/abs","safe.txt","a/../b"])await assert.rejects(z.add(path,"x"));
});

test("optional partial speech requires an explicit choice, marked in the archive",async()=>{
  const s=session(15);s.job.speechDone=false;
  await assert.rejects(packageLesson(s.job,s.options),{code:"SPEECH_PENDING"});
  const z=await unpack(await packageLesson(s.job,{...s.options,allowPartialSpeech:true}));
  const m=await json(z,"lesson.json");
  assert.equal(m.textStatus.speech,"partial");assert.equal(m.coverage.fullLesson,false);
  assert.equal(m.frames.length,16);assert.equal(m.captions.length,2);
  assert.match(await z.file("START-HERE.md").async("string"),/Расшифровка речи неполная/);
});
