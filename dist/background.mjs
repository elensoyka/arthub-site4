// Browser policy can freeze or discard an entire page, including its workers.
// Keep timers off the processing path. Only a visible, responsive page can
// conclude that an operation has timed out.
export function visibleDeadline(ms,expire,doc=globalThis.document,win=globalThis.window){
  let active=true,timer,epoch=0;
  function suspend(){epoch++;clearTimeout(timer);}
  function reset(){
    suspend();
    if(!active||doc?.hidden)return;
    const start=epoch;
    timer=setTimeout(()=>{
      if(!active||start!==epoch||doc?.hidden)return;
      dispose();expire();
    },ms);
  }
  function dispose(){
    active=false;suspend();
    doc?.removeEventListener("visibilitychange",reset);
    doc?.removeEventListener("freeze",suspend);
    doc?.removeEventListener("resume",reset);
    win?.removeEventListener("pagehide",suspend);
    win?.removeEventListener("pageshow",reset);
  }
  doc?.addEventListener("visibilitychange",reset);
  doc?.addEventListener("freeze",suspend);
  doc?.addEventListener("resume",reset);
  win?.addEventListener("pagehide",suspend);
  win?.addEventListener("pageshow",reset);
  reset();
  return {reset,dispose};
}

export function recoveryKind(job,count){
  if(!job)return "empty";
  if(job.complete)return "ready";
  if(job.frames===count&&(!job.options.speech||job.speechDone))return "stored";
  return job.key==="demo-1"?"demo":"file";
}

// Only remember the local session ID in this tab. Never copy the original
// video into storage, and never start a manually paused session on reload.
const bookmark="motion-lab-active-v1";
export function rememberRun(id){
  try{if(id)sessionStorage.setItem(bookmark,id);else sessionStorage.removeItem(bookmark);}catch{}
}
export function pendingRun(){
  try{return sessionStorage.getItem(bookmark);}catch{return null;}
}

export function createScreenKeeper(api,onState){
  let wanted=false,lock=null,pending=false;
  async function update(enabled){
    wanted=enabled;
    if(!wanted){
      const last=lock;lock=null;
      onState("off");
      if(last)await last.release().catch(()=>{});
      return;
    }
    if(pending||lock)return;
    if(!api){onState("unavailable");return;}
    pending=true;
    try{
      const next=await api.request("screen");
      if(!wanted){await next.release().catch(()=>{});return;}
      lock=next;
      next.addEventListener("release",()=>{
        if(lock!==next)return;
        lock=null;if(wanted)onState("unavailable");
      },{once:true});
      onState("held");
    }catch{if(wanted)onState("unavailable");}
    finally{pending=false;}
  }
  return update;
}

export function runStage(stage,job,{file,cap,signal,progress=()=>{}}){
  return new Promise((resolve,reject)=>{
    if(signal.aborted){reject(new DOMException("Остановлено","AbortError"));return;}
    const worker=new Worker(new URL("./processing-worker.mjs",import.meta.url),{type:"module"});
    const watchdog=visibleDeadline(120000,()=>finish(Error("Нет ответа обработчика")));
    function stop(){finish(new DOMException("Остановлено","AbortError"));}
    function finish(error,value){
      worker.onmessage=worker.onerror=worker.onmessageerror=null;
      watchdog.dispose();signal.removeEventListener("abort",stop);
      worker.terminate();
      if(error)reject(error);else resolve(value);
    }
    signal.addEventListener("abort",stop,{once:true});
    worker.onerror=event=>{event.preventDefault();finish(Error(event.message||"Обработчик недоступен"));};
    worker.onmessageerror=()=>finish(Error("Ошибка передачи результата"));
    worker.onmessage=({data})=>{
      if(data.type==="progress"){watchdog.reset();progress(data);return;}
      if(data.type==="done")finish(null,data.result);
      else finish(Object.assign(Error(data.message),{name:data.name||"Error"}));
    };
    try{worker.postMessage({stage,id:job.id,file,cap});}
    catch(e){finish(e);}
  });
}

export function waitForReturn(signal,doc=globalThis.document){
  return new Promise((resolve,reject)=>{
    function finish(){
      if(doc.hidden&&!signal.aborted)return;
      signal.removeEventListener("abort",finish);
      doc.removeEventListener("visibilitychange",finish);
      if(signal.aborted)reject(new DOMException("Остановлено","AbortError"));
      else resolve();
    }
    doc.addEventListener("visibilitychange",finish);
    signal.addEventListener("abort",finish,{once:true});
    finish();
  });
}
