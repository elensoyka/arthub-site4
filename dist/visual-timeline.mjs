// Lightweight local visual-change detection, not semantic recognition.
// A 32x24 RGB signature preserves color and spatial change. No image upload.
const W=32,H=24;
export function signatureDistance(a,b){
 if(!a||!b||a.length!==W*H*3||b.length!==a.length)throw Error("Invalid frame signature");
 let sum=0;for(let i=0;i<a.length;i++)sum+=Math.abs(a[i]-b[i]);
 return sum/(a.length*255);
}
export function selectEvidence(frames){
 if(!frames.length)return {keyframes:[],changes:[],threshold:.075};
 const keyframes=new Map(),changes=[];const keep=(f,reason)=>{const x=keyframes.get(f.n);if(x){if(!x.reasons.includes(reason))x.reasons.push(reason);}else keyframes.set(f.n,{n:f.n,time:f.t,reasons:[reason]});};
 const threshold=.075,contextSeconds=20;
 keep(frames[0],"start");let lastKey=frames[0].t,prev=frames[0],anchor=prev;
 for(const f of frames.slice(1)){
  const adjacent=signatureDistance(prev.signature,f.signature),accumulated=signatureDistance(anchor.signature,f.signature);
  if(adjacent>=threshold||accumulated>=.13){
   changes.push({before:prev.n,after:f.n,time:f.t,adjacent:Number(adjacent.toFixed(4)),sinceAnchor:Number(accumulated.toFixed(4))});
   keep(prev,"before_visual_change");keep(f,"after_visual_change");lastKey=f.t;anchor=f;
  }else if(f.t-lastKey>=contextSeconds){
   keep(f,"periodic_context");lastKey=f.t;anchor=f;
  }
  prev=f;
 }
 keep(frames[frames.length-1],"end");
 return {keyframes:[...keyframes.values()].sort((a,b)=>a.n-b.n),changes,threshold,contextSeconds};
}
async function getSignature(blob,canvas){
 let img,url;
 try{
  if(typeof createImageBitmap==="function"){try{img=await createImageBitmap(blob)}catch{}}
  if(!img){url=URL.createObjectURL(blob);img=new Image();img.src=url;await img.decode();}
  const ctx=canvas.getContext("2d",{willReadFrequently:true});ctx.fillStyle="#fff";ctx.fillRect(0,0,W,H);ctx.drawImage(img,0,0,W,H);
  const rgba=ctx.getImageData(0,0,W,H).data,rgb=new Uint8Array(W*H*3);
  for(let i=0,j=0;i<rgba.length;i+=4){rgb[j++]=rgba[i];rgb[j++]=rgba[i+1];rgb[j++]=rgba[i+2];}
  return rgb;
 }finally{img?.close?.();if(url)URL.revokeObjectURL(url);}
}
export async function scanVisualTimeline(job,readRows,{signal,onProgress=()=>{}}={}){
 const canvas=typeof document==="undefined"?new OffscreenCanvas(W,H):document.createElement("canvas");canvas.width=W;canvas.height=H;
 // 2.3KB per sampled frame; scan in small batches without retaining JPEGs.
 const signatures=[];const errors=[];
 try{
  for(let from=0;from<job.frames;from+=16){
   if(signal?.aborted)throw new DOMException("Остановлено","AbortError");
   const batch=await readRows("frames",job.id,from,Math.min(job.frames-1,from+15));
   for(const f of batch){
    if(signal?.aborted)throw new DOMException("Остановлено","AbortError");
    try{signatures.push({n:f.n,t:f.t,signature:await getSignature(f.blob,canvas)})}
    catch(e){errors.push({n:f.n,time:f.t,error:String(e.message||e)});}
   }
   onProgress(Math.min(from+16,job.frames),job.frames);
   // Each bitmap and IndexedDB read already yields to the event loop.
  }
  const result=selectEvidence(signatures);
  return {...result,scanned:signatures.length,expected:job.frames,complete:signatures.length===job.frames,errors,method:"RGB thumbnail difference; camera motion, subtitles and lighting can trigger false changes",semanticRecognition:false};
 }finally{canvas.width=canvas.height=1;}
}
