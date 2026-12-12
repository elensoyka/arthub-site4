// Pure timeline contract. No network, credentials or inference.
export function samplingPlan(duration,step){
  if(!Number.isFinite(duration)||duration<=0||!Number.isFinite(step)||step<=0)throw Error("Некорректная длительность или интервал.");
  const tail=Math.max(0,duration-Math.min(.1,duration/2));
  const regular=Math.floor(tail/step)+1;
  const extra=tail-(regular-1)*step>.001?1:0;
  const count=regular+extra;
  return {count,tail,at:n=>n<regular?n*step:tail,end:n=>n+1<count?(n+1<regular?(n+1)*step:tail):duration};
}
export async function auditCoverage(job,readRows,{plan=samplingPlan(job.duration,job.options.interval),onFrame}={}){
  // Older sessions stored the scheduled time only. Current sessions also
  // require the independently recorded seek position.
  let seen=0,first=null,last=null;const missing=[],frames=[];
  for(let from=0;from<plan.count;from+=32){
    const list=await readRows("frames",job.id,from,Math.min(plan.count-1,from+31));
    const map=new Map(list.map(f=>[f.n,f]));
    for(let n=from;n<Math.min(plan.count,from+32);n++){
      const f=map.get(n),target=plan.at(n);
      if(!f||!f.blob?.size||!Number.isFinite(f.t)||Math.abs(f.t-target)>.002||
        (!plan.legacy&&(!Number.isFinite(f.actualTime)||Math.abs(f.actualTime-target)>Math.min(.3,job.options.interval/2)))){
        missing.push(n);continue;
      }
      if(onFrame)await onFrame(f);
      seen++;if(first===null)first=f.t;last=f.t;
      frames.push({n,time:f.t,end:plan.end(n),actualTime:f.actualTime,width:f.w,height:f.h,archivePart:Math.floor(n/32)+1});
    }
  }
  return {verified:seen===plan.count&&job.frames===plan.count,expected:plan.count,seen,first,last,duration:job.duration,interval:job.options.interval,missing,frames};
}
const TERMS=[["v-fold",/\bv[ -]?fold\b|v[ -]?образн/iu],["parallel-fold",/parallel[ -]?fold|параллельн.{0,12}сгиб/iu],["slider",/\bslider\b|pull[ -]?tab|ползунок|язычок/iu],["rotary",/\bwheel\b|rotat|колесо|вращен/iu],["spiral",/spiral|спирал/iu],["glue",/\bglue\b|adhesive|скле|клеев/iu],["cut",/\bcut\b|разрез|вырез/iu],["fold",/\bfold\b|crease|сгиб/iu]];
export function researchManifest(job,audit,captions,voice){
  const evidence=audit.frames||[],batches=[];
  for(let i=0;i<evidence.length;i+=12){
    const frames=evidence.slice(i,i+12),start=frames[0].time,end=frames[frames.length-1].end;
    const overlap=rows=>rows.filter(r=>r.end>start&&r.start<end).map(({start,end,text})=>({start,end,text}));
    const text=[...overlap(captions),...overlap(voice)];
    const hints=TERMS.filter(([,re])=>text.some(t=>re.test(t.text||""))).map(([term])=>term);
    batches.push({index:batches.length+1,start,end,frames:frames.map(f=>({n:f.n,time:f.time,archivePart:f.archivePart})),captions:overlap(captions),speech:overlap(voice),keywordHints:hints,status:"awaiting_visual_interpretation"});
  }
  const ocr=job.options.ocr?(job.ocrDone===audit.expected?"complete":"partial"):"disabled";
  const speech=job.options.speech?(job.speechDone?(job.audioNote?"no_audio":"complete"):"partial"):"disabled";
  return {schema:"motionlab.lesson-evidence.v1",mode:"local-no-api",source:{name:job.name,duration:job.duration,interval:job.options.interval},coverage:{...audit,frames:undefined},textStatus:{ocr,speech,notes:job.textNotes||[]},frames:evidence,segments:batches,stages:{extraction:audit.verified?"verified_sampling":"incomplete",text:ocr==="partial"||speech==="partial"?"partial":"ready_or_disabled",interpretation:"not_run",atlasComparison:"not_run",geometry:"not_run",kinematics:"not_run",print:"not_run",assemblyCinema:"not_run",publication:"not_run"},candidates:[],notes:["Сетка времени проверена по сохранённым кадрам; это не проверка каждого видеокадра и не гарантия распознавания всех событий между выборками.","Подсказки по словам не являются распознанными механизмами. Геометрия и размеры не выведены.","Полные кадры находятся в ZIP-частях из экспорта (по 32 кадра). Все сегменты по 12 кадров включены в этот манифест."]};
}
