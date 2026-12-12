import {visibleDeadline} from "./background.mjs";
export function time(t,decimal=false){
  const ms=Math.max(0,Math.round((Number(t)||0)*1000)),s=Math.floor(ms/1000);
  const h=Math.floor(s/3600),m=Math.floor(s/60)%60,sec=s%60;
  return (h?String(h).padStart(2,"0")+":":"")+String(m).padStart(2,"0")+":"+String(sec).padStart(2,"0")+(decimal?"."+String(ms%1000).padStart(3,"0"):"");
}
export function bound(task,ms,label){
  let timer;
  return Promise.race([task,new Promise((_,reject)=>timer=visibleDeadline(ms,()=>reject(Error(label))))]).finally(()=>timer.dispose());
}
export function eventOnce(el,name,ms=18000,signal){
  return new Promise((resolve,reject)=>{
    if(signal?.aborted){reject(new DOMException("Остановлено","AbortError"));return;}
    function clean(){
      timer.dispose();
      el.removeEventListener(name,ok);el.removeEventListener("error",bad);
      signal?.removeEventListener("abort",abort);
    }
    function ok(){clean();resolve();}
    function bad(){clean();reject(Error("Браузер не смог прочитать запись. Попробуйте MP4 с кодеком H.264."));}
    function abort(){clean();reject(new DOMException("Остановлено","AbortError"));}
    const timer=visibleDeadline(ms,()=>{
      clean();reject(Error(name==="loadedmetadata"?"Не удалось прочитать сведения о видео. Если файл хранится в облаке, сохраните его на устройство и выберите снова.":"Браузер не успел прочитать кадр. Откройте вкладку на переднем плане и повторите."));
    });
    el.addEventListener(name,ok,{once:true});el.addEventListener("error",bad,{once:true});
    signal?.addEventListener("abort",abort,{once:true});
  });
}
export async function seekTo(video,t,signal){
  t=Math.max(0,Math.min(t,video.duration-.0001));
  if(Math.abs(video.currentTime-t)<.0005 && video.readyState>=2 && !video.seeking)return;
  const wait=eventOnce(video,"seeked",60000,signal);video.currentTime=t;await wait;
}
export async function decoder(url,signal){
  const v=document.createElement("video");v.muted=true;v.playsInline=true;v.preload="metadata";
  const meta=eventOnce(v,"loadedmetadata",120000,signal);v.src=url;v.load();
  try{
    await meta;
    if(!Number.isFinite(v.duration)){const wait=eventOnce(v,"seeked",60000,signal);v.currentTime=1e10;await wait;await seekTo(v,0,signal);}
    if(!Number.isFinite(v.duration)||v.duration<=0)throw Error("Не удалось определить длительность файла.");
    if(v.readyState<2)await seekTo(v,Math.min(.001,v.duration/2),signal);
    return v;
  }catch(e){releaseVideo(v);throw e;}
}
export function releaseVideo(v){v.pause();v.removeAttribute("src");v.load();}
export function drawFrame(v,maxSide){
  const scale=Math.min(1,maxSide/Math.max(v.videoWidth,v.videoHeight));
  const c=document.createElement("canvas");c.width=Math.max(1,Math.round(v.videoWidth*scale));c.height=Math.max(1,Math.round(v.videoHeight*scale));
  const ctx=c.getContext("2d",{alpha:false,willReadFrequently:true});if(!ctx)throw Error("Недостаточно памяти для кадра.");
  let frame;
  try{if(typeof VideoFrame!=="undefined"){frame=new VideoFrame(v,{timestamp:Math.round(v.currentTime*1e6)});ctx.drawImage(frame,0,0,c.width,c.height);}else ctx.drawImage(v,0,0,c.width,c.height);}
  catch{ctx.drawImage(v,0,0,c.width,c.height);}
  finally{frame?.close();}
  return c;
}
export const jpeg=canvas=>new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error("Недостаточно памяти для сохранения кадра.")),"image/jpeg",.87));
export async function createOcr(lang){
  if(!globalThis.Tesseract)throw Error("Не загрузился модуль распознавания. Обновите страницу.");
  const base=new URL("./vendor/",import.meta.url).href;
  const worker=await bound(Tesseract.createWorker(lang,1,{workerPath:base+"worker.min.js",corePath:base+"tesseract-core-lstm.wasm.js",langPath:base,workerBlobURL:false,errorHandler:()=>{}}),90000,"Не удалось загрузить словарь OCR. Проверьте соединение и повторите.");
  await worker.setParameters({tessedit_pageseg_mode:"6",preserve_interword_spaces:"0"});
  return worker;
}
