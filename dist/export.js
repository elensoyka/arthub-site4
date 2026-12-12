import {rows} from "./store.js";
import {time} from "./media.js";
const scripts=new Map();
function load(filename) {
  if(!scripts.has(filename))scripts.set(filename,new Promise((resolve,reject)=>{
    const el=document.createElement("script");el.src="./vendor/"+filename;el.onload=resolve;el.onerror=()=>{scripts.delete(filename);reject(Error("Не удалось открыть модуль экспорта."))};document.head.append(el);
  }));
  return scripts.get(filename);
}
function stamp(t){const val=time(t,true).replace(".",",");return val.split(":").length===2?"00:"+val:val;}
export const srt=segments=>segments.filter(x=>x.text.trim()).map((r,i)=>[i+1,stamp(r.start)+" --> "+stamp(r.end),r.text.trim(),""].join("\n")).join("\n");
const transcript=segments=>segments.map(x=>"["+time(x.start)+"] "+x.text).join("\n");
export const partSize=32;
// JPEGs are already compressed. Leave headroom for the ZIP allocator, its
// output buffer, and the video decoder (particularly on mobile browsers).
const maxFullBytes=64*1024*1024,maxFullFrames=512;
const baseName=job=>job.name.replace(/\.[a-z0-9]{2,5}$/i,"").replace(/[^\p{L}\d_-]/gu,"-").slice(0,60)||"lesson";
export async function inspectExport(job,read=rows,grid=null){
  const interval=job.options.interval, duration=job.duration;
  const expected=grid?.count??Math.ceil(duration/interval),saved=Math.max(0,Math.min(job.frames,expected));
  const span=(start,end)=>({firstFrame:start+1,lastFrame:end,range:grid?[grid.at(start),grid.end(end-1)]:[start*interval,Math.min(duration,end*interval)]});
  const missingRanges=[],parts=[],storedIndexes=[];
  let frameBytes=0;
  for(let start=0;start<saved;start+=partSize){
    const end=Math.min(saved,start+partSize);
    const batch=await read("frames",job.id,start,end-1);
    const indexes=new Set();
    for(const f of batch){
      if(!Number.isInteger(f.n)||f.n<start||f.n>=end||indexes.has(f.n)||!(f.blob?.size>0))continue;
      indexes.add(f.n);frameBytes+=f.blob.size;storedIndexes.push(f.n);
    }
    parts.push({...span(start,end),part:parts.length+1,storedFrames:indexes.size,indexes:[...indexes].sort((a,b)=>a-b)});
  }
  // Walk the stored IDs, not every possible ID in a missing tail.
  let next=0;
  for(const n of storedIndexes.sort((a,b)=>a-b)){
    if(n>next)missingRanges.push(span(next,n));
    next=n+1;
  }
  if(next<expected)missingRanges.push(span(next,expected));
  const storedFrames=storedIndexes.length,processingComplete=Boolean(job.complete);
  return {source:job.name,duration,interval,processingComplete,expectedFrames:expected,
    storedFrames,frameBytes,parts,missingRanges,framesComplete:storedFrames===expected,
    wholeZipAvailable:storedFrames>0&&frameBytes<=maxFullBytes&&storedFrames<=maxFullFrames};
}
function sessionMetadata(plan){
  const {parts,wholeZipAvailable,frameBytes,...status}=plan;
  return {...status,availableParts:parts.map(({indexes,...rest})=>rest)};
}
function validFrames(rows,part){
  const index=new Set(part.indexes),seen=new Set();
  const result=rows.filter(f=>index.has(f.n)&&!seen.has(f.n)&&f.blob?.size>0&&seen.add(f.n)).sort((a,b)=>a.n-b.n);
  if(result.length!==index.size)throw Error("Сеанс изменился во время экспорта. Откройте экспорт заново.");
  return result;
}
export async function makeExport(job,kind,part=0,track="captions",update=()=>{},plan=null){
  const base=baseName(job);
  if(kind==="srt"||kind==="txt"){
    const lines=await rows(track,job.id);
    return {name:base+"-"+track+"."+kind,blob:new Blob([kind==="srt"?srt(lines):transcript(lines)],{type:"text/plain;charset=utf-8"})};
  }
  plan=plan||await inspectExport(job);
  if(kind==="index")return {name:base+"-coverage.json",blob:new Blob([JSON.stringify(sessionMetadata(plan),null,2)],{type:"application/json"})};
  const whole=kind==="zip-all";
  if(whole&&!plan.wholeZipAvailable)throw Error("Сеанс слишком большой для одного архива. Скачайте его по частям.");
  const selection=whole?plan.parts:[plan.parts[part]];
  if(!selection.length||selection.some(p=>!p))throw Error("Нет сохранённых кадров для экспорта.");
  if(!selection.some(p=>p.storedFrames))throw Error("В этой части нет сохранённых кадров.");
  const from=selection[0].range[0],until=whole&&plan.framesComplete?job.duration:selection.at(-1).range[1];
  const between=arr=>arr.filter(x=>x.end>from&&x.start<until);
  const [cc,speech]=await Promise.all([rows("captions",job.id),rows("voice",job.id)]);
  const caps=whole?cc:between(cc),voice=whole?speech:between(speech);
  const name=base+(whole?(plan.processingComplete&&plan.framesComplete?"-all":"-saved"):"-"+String(part+1).padStart(2,"0"));
  const readPart=p=>rows("frames",job.id,p.firstFrame-1,p.lastFrame-1).then(batch=>validFrames(batch,p));
  if(kind==="zip"||whole){
    await load("jszip.js");const z=new JSZip();
    const status=sessionMetadata(plan);
    const manifest={source:job.name,duration:job.duration,interval:plan.interval,range:[from,until],options:job.options,
      frames:[],captions:caps,speech:voice,coverage:{...status,mode:whole?"all-saved":"part",
        part:whole?null:part+1,expectedToExport:selection.reduce((n,p)=>n+p.storedFrames,0),
        allStoredFrames:whole||selection[0].storedFrames===plan.storedFrames,
        fullLesson:false,exportedFrames:0}};
    let bytes=0;
    for(const item of selection){
      for(const f of await readPart(item)){
        bytes+=f.blob.size;
        if(whole&&bytes>maxFullBytes)throw Error("Размер сеанса изменился. Скачайте архив по частям.");
        const path="frames/"+String(f.n+1).padStart(5,"0")+"-"+time(f.t,true).replaceAll(":","-")+".jpg";
        z.file(path,await f.blob.arrayBuffer());manifest.frames.push({time:f.t,path,width:f.w,height:f.h});
      }
      if(whole)update(manifest.frames.length+" / "+plan.storedFrames+" кадров");
    }
    manifest.coverage.exportedFrames=manifest.frames.length;
    manifest.coverage.fullLesson=manifest.coverage.allStoredFrames&&plan.framesComplete&&plan.processingComplete;
    for(const [prefix,arr] of [["captions",caps],["speech",voice]]){if(arr.length){z.file(prefix+".srt",srt(arr));z.file(prefix+".txt",transcript(arr));}}
    z.file("lesson.json",JSON.stringify(manifest,null,2));
    return {name:name+".zip",blob:await z.generateAsync({type:"blob",compression:"STORE",streamFiles:true},m=>update(Math.round(m.percent)+"%"))};
  }
  const frames=await readPart(selection[0]);
  await load("pdf-lib.js");const doc=await PDFLib.PDFDocument.create();doc.setTitle(job.name);
  for(const [i,f] of frames.entries()){
    const page=doc.addPage([595.28,841.89]);const img=await doc.embedJpg(await f.blob.arrayBuffer());
    const size=img.scaleToFit(523,470);page.drawImage(img,{x:(595.28-size.width)/2,y:781-size.height,width:size.width,height:size.height});
    const cap=caps.find(c=>c.start<=f.t&&f.t<c.end)?.text||"";
    const words=voice.filter(c=>c.start<f.t+job.options.interval&&c.end>f.t).map(c=>c.text).join(" ");
    const canvas=document.createElement("canvas");canvas.width=1046;canvas.height=1350;
    const ctx=canvas.getContext("2d");ctx.fillStyle="white";ctx.fillRect(0,0,1046,1350);ctx.fillStyle="#262532";
    let y=45;
    function draw(txt,font,lineHeight){ctx.font=font;let line="";for(const word of txt.split(/\s+/)){if(ctx.measureText(line+" "+word).width>1014 && line){ctx.fillText(line,10,y);y+=lineHeight;line=word;}else line+=(line?" ":"")+word;}ctx.fillText(line,10,y);y+=lineHeight+10;}
    draw(time(f.t,true)+"   /   "+job.name,"bold 29px sans-serif",35);
    if(cap)draw("Субтитры · "+cap,"26px sans-serif",32);if(words)draw("Речь · "+words,"25px sans-serif",31);
    const trimmed=document.createElement("canvas");trimmed.width=1046;trimmed.height=Math.min(y,1350);trimmed.getContext("2d").drawImage(canvas,0,0);
    const label=await doc.embedPng(trimmed.toDataURL("image/png"));const ls=label.scaleToFit(523,Math.max(80,738-size.height));
    page.drawImage(label,{x:36,y:761-size.height-ls.height,width:ls.width,height:ls.height});
    canvas.width=canvas.height=trimmed.width=trimmed.height=1;
    update((i+1)+" / "+frames.length);
  }
  return {name:name+".pdf",blob:new Blob([await doc.save()],{type:"application/pdf"})};
}
