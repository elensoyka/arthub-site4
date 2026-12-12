import {getJob,rows,saveCapturedFrame,saveOcrFrame} from "./store.js";
import {samplingPlan} from "./research-pipeline.mjs?v=9";

// The worker owns the input, decoder, and IndexedDB checkpoints. The UI
// receives progress only. No animation callbacks, polling, or UI acknowledgements.
function report(job,n){
  postMessage({type:"progress",n,updated:job.updated,captions:job.captions});
}
async function capture(job,file,plan,cap){
  if(!self.VideoDecoder||!self.OffscreenCanvas)throw Error("WebCodecs недоступен");
  const {Input,ALL_FORMATS,BlobSource,CanvasSink}=await import("./vendor/mediabunny.mjs");
  const input=new Input({formats:ALL_FORMATS,source:new BlobSource(file,{maxCacheSize:2*1024*1024})});
  try{
    const track=await input.getPrimaryVideoTrack();
    if(!track||!await track.canDecode())throw Error("Декодирование видео недоступно");
    const w=track.displayWidth,h=track.displayHeight;
    if(!w||!h)throw Error("Нет размеров кадра");
    const scale=Math.min(1,cap/Math.max(w,h));
    const sink=new CanvasSink(track,{width:Math.max(1,Math.round(w*scale)),height:Math.max(1,Math.round(h*scale)),fit:"fill",poolSize:2});
    const start=job.frames;
    function* points(){for(let n=start;n<plan.count;n++)yield plan.at(n);}
    job.captureEngine="webcodecs";
    for await(const sample of sink.canvasesAtTimestamps(points())){
      const n=job.frames,t=plan.at(n);
      if(!sample||!Number.isFinite(sample.timestamp)||Math.abs(sample.timestamp-t)>Math.min(.3,job.options.interval/2))
        throw Error("Для этого таймкода нужен видеоплеер");
      const canvas=sample.canvas;
      const blob=await canvas.convertToBlob({type:"image/jpeg",quality:.87});
      if(!blob.size||blob.type!=="image/jpeg")throw Error("Не удалось сохранить JPEG");
      await saveCapturedFrame(job,{n,t,end:plan.end(n),actualTime:sample.timestamp,blob,w:canvas.width,h:canvas.height});
      report(job,n+1);
    }
    if(job.frames!==plan.count)throw Error("Видеодорожка закончилась раньше");
  }finally{input.dispose();}
}

async function recognize(job,plan){
  if(!self.Worker||!self.OffscreenCanvas||!self.createImageBitmap)throw Error("Нужен режим совместимости");
  await import("./vendor/tesseract.js");
  const {createOcr}=await import("./media.js?v=10");
  const {captionImage}=await import("./caption-image.js?v=10");
  const engine=await createOcr(job.options.lang);
  try{
    job.ocrEngine="worker";
    for(let n=job.ocrDone||0;n<plan.count;n++){
      const [frame]=await rows("frames",job.id,n,n);
      const image=await createImageBitmap(frame.blob);
      let crop;
      try{
        crop=captionImage(image,job.options);
        const {data}=await engine.recognize(crop);
        await saveOcrFrame(job,frame,data.confidence>=30?data.text.trim():"");
        report(job,n+1);
      }finally{image.close();if(crop)crop.width=crop.height=1;}
    }
  }finally{await engine.terminate().catch(()=>{});}
}
async function processStage({stage,id,file,cap}){
  const job=await getJob(id);
  if(!job)throw Error("Сеанс недоступен");
  const plan=samplingPlan(job.duration,job.options.interval);
  if(stage==="capture")return capture(job,file,plan,cap);
  if(stage==="ocr")return recognize(job,plan);
  if(stage==="timeline"){
    if(!self.OffscreenCanvas||!self.createImageBitmap)throw Error("Нужен режим совместимости");
    const {scanVisualTimeline}=await import("./visual-timeline.mjs?v=10");
    const result=await scanVisualTimeline(job,rows,{onProgress:n=>report(job,n)});
    if(!result.complete)throw Error("Не все кадры доступны в потоке");
    return result;
  }
  throw Error("Неизвестный этап");
}
self.onmessage=({data})=>{
  processStage(data).then(result=>postMessage({type:"done",result}),
    error=>postMessage({type:"error",name:error?.name,message:error?.message||String(error)}));
};
