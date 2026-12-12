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
export async function makeExport(job,kind,part=0,track="captions",update=()=>{}){
  const base=job.name.replace(/\.[a-z0-9]{2,5}$/i,"").replace(/[^\p{L}\d_-]/gu,"-").slice(0,60)||"lesson";
  if(kind==="srt"||kind==="txt"){
    const lines=await rows(track,job.id);
    return {name:base+"-"+track+"."+kind,blob:new Blob([kind==="srt"?srt(lines):transcript(lines)],{type:"text/plain;charset=utf-8"})};
  }
  const first=part*partSize,last=Math.min(job.frames,first+partSize)-1;
  const [frames,cc,speech]=await Promise.all([rows("frames",job.id,first,last),rows("captions",job.id),rows("voice",job.id)]);
  const from=frames[0]?.t??first*job.options.interval,until=frames[frames.length-1]?.end??Math.min(job.duration,(last+1)*job.options.interval);
  const between=arr=>arr.filter(x=>x.end>from&&x.start<until);
  const caps=between(cc),voice=between(speech);
  const name=base+"-"+String(part+1).padStart(2,"0");
  if(kind==="zip"){
    await load("jszip.js");const z=new JSZip();
    const manifest={source:job.name,duration:job.duration,interval:job.options.interval,range:[from,until],options:job.options,frames:[],captions:caps,speech:voice};
    for(const f of frames){
      const path="frames/"+String(f.n+1).padStart(5,"0")+"-"+time(f.t,true).replaceAll(":","-")+".jpg";
      z.file(path,await f.blob.arrayBuffer());manifest.frames.push({time:f.t,path,width:f.w,height:f.h});
    }
    for(const [prefix,arr] of [["captions",caps],["speech",voice]]){if(arr.length){z.file(prefix+".srt",srt(arr));z.file(prefix+".txt",transcript(arr));}}
    z.file("lesson.json",JSON.stringify(manifest,null,2));
    return {name:name+".zip",blob:await z.generateAsync({type:"blob",compression:"STORE"},m=>update(Math.round(m.percent)+"%"))};
  }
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
