// Local deterministic draft generation. No fetch, no AI service.
export const engineSource={"repository":"elensoyka/popup-studio-ipad","commit":"b18e2ace3d272ae781a6a423af97c8dd8f5c7e29","source":"production-site/dist/studio-engine.js"};
const V=/\bv[\s-]*fold\b|v[\s-]*образн\w*|ви[\s-]*фолд/iu;
const shapes=[["triangle",/triangle|треугольн/iu],["ellipse",/semi[ -]?(?:circle|ellipse)|half[ -]?(?:circle|ellipse)|полукруг|полуэллипс/iu],["v",/rectangle|прямоугольн/iu]];
const supported=["v","triangle","ellipse"];
const defaults={v:{width:100,height:65},triangle:{width:100,height:65},ellipse:{width:110,height:55}};
function measurement(t,axis){
 const names=axis==="width"?"width|ширина|шириной|диаметр":"height|высота|высотой";
 const re=new RegExp("(?:^|[^a-zа-яё])(?:"+names+")\\s*(?:is|равна|[:=])?\\s*(\\d+(?:[.,]\\d+)?)\\s*(mm|cm|мм|см)(?![a-zа-яё])","giu");
 return [...t.matchAll(re)].map(m=>Number(m[1].replace(",","."))*(/^(cm|см)$/iu.test(m[2])?10:1));
}
const unique=a=>[...new Set(a)];
export function draftProject(E,type,params,id="draft-1"){
 if(!supported.includes(type)||!params||!Number.isFinite(params.width)||!Number.isFinite(params.height))throw Error("Unsupported local template");
 const def=E.defs.find(d=>d.id===type);
 for(const k of ["width","height"]){const lim=def.params.find(p=>p.key===k);if(params[k]<lim.min||params[k]>lim.max)throw Error("Parameter outside engine range: "+k)}
 const project=E.normalize({size:"A4",paperAuto:false,paperThickness:.3,items:[{id,type,params:{width:params.width,height:params.height},y:0,vAngle:90}]});
 const item=project.items[0],development=E.development(item),assessment=E.assess(project);
 const angles=[...Array.from({length:13},(_,i)=>15*i),...Array.from({length:12},(_,i)=>165-15*i)];
 const poses=angles.map(angle=>{const p=E.solve(project,angle);return {angle,errors:p.errors,finite:p.groups.length===1&&p.groups.every(g=>g.faces.length>0&&g.faces.every(f=>f.p.length>=3&&f.p.flat().every(Number.isFinite))),groups:p.groups.map(g=>({id:g.id,faces:g.faces.map(f=>({p:f.p,role:f.role||null}))})),pages:p.pages||null}});
 const faults=Object.entries(assessment).filter(([,v])=>Array.isArray(v)&&v.length).map(([k,v])=>({kind:k,items:v}));
 const points=[...development.poly,...development.tabs.flatMap(t=>t.p)];
 const bounds={minX:Math.min(...points.map(p=>p[0])),maxX:Math.max(...points.map(p=>p[0])),minY:Math.min(...points.map(p=>p[1])),maxY:Math.max(...points.map(p=>p[1]))};
 const print=E.layoutPrintSheets("A4",[{w:bounds.maxX-bounds.minX,h:bounds.maxY-bounds.minY}]);
 const mount=E.solve(project,180).groups[0].mounts;
 const passed=!faults.length&&!development.problems.length&&poses.every(p=>p.finite&&!p.errors.length)&&!print.unplaced.length&&mount.length===2&&mount.flat(2).every(Number.isFinite);
 return {project,development,assessment,faults,poses,mount,bounds,print,passed,validation:{sampledPoses:angles.length,angles,scope:"engine assessment of closed state, finite geometry at sampled positions, and A4 fit; not continuous collision proof or physical prototype",physicalTest:false,sourceMatch:false}};
}
export function makeDraftPlan(evidence,E,index){
 if(!evidence?.coverage?.verified)throw Error("Full timeline coverage required");
 const found=new Map(),unresolved=[];
 for(const segment of evidence.segments||[]){
  const records=[...(segment.captions||[]),...(segment.speech||[])];
  for(const r of records){
   const t=r.text||"";if(!V.test(t))continue;
   const types=shapes.filter(([,re])=>re.test(t)).map(([type])=>type);
   if(types.length>1){unresolved.push({segment:segment.index,start:r.start,end:r.end,reason:"multiple shape terms in one statement",text:t});continue;}
   const type=types[0]||"v";
   if(!found.has(type))found.set(type,{type,evidence:[],measurements:[],shapeExplicit:false});
   const f=found.get(type);f.shapeExplicit||=types.length===1;
   f.evidence.push({segment:segment.index,start:r.start,end:r.end,text:t,shapeExplicit:types.length===1});
   const w=unique(measurement(t,"width")),h=unique(measurement(t,"height"));
   if(types.length===1&&w.length===1&&h.length===1)f.measurements.push({width:w[0],height:h[0],segment:segment.index,start:r.start});
  }
 }
 const source=evidence.source?.name||"";
 const match=source.match(/(?:lesson|урок)[\s_-]*(\d{1,3})(?!\d)/iu);
 const sourceLesson=match?Number(match[1]):null;
 const references=index.entries.filter(x=>sourceLesson!==null?x.lesson===sourceLesson:x.type==="v");
 const candidates=[];
 for(const f of found.values()){
  const dimensions=unique(f.measurements.map(x=>x.width+"x"+x.height));
  const explicit=dimensions.length===1?f.measurements[0]:null;
  const params=explicit?{width:explicit.width,height:explicit.height}:defaults[f.type];
  const basis=explicit?"text_reported_dimensions_unverified":dimensions.length>1?"conflicting_dimensions_template_only":"default_dimensions_template_only";
  try{const result=draftProject(E,f.type,params,"draft-"+(candidates.length+1));
   candidates.push({id:"draft-"+(candidates.length+1),type:f.type,params,shapeExplicit:f.shapeExplicit,dimensionBasis:basis,evidence:f.evidence,measurements:f.measurements,project:result.project,checks:{passed:result.passed,validation:result.validation,faults:result.faults,printUnplaced:result.print.unplaced},status:result.passed?"engine_checked_draft":"blocked_by_engine"});
  }catch(e){unresolved.push({type:f.type,reason:e.message,evidence:f.evidence});}
 }
 return {schema:"motionlab.atlas-draft-bundle.v1",mode:"local-no-api",engine:engineSource,source:evidence.source,coverage:evidence.coverage,textStatus:evidence.textStatus,visualTimeline:evidence.visualTimeline||null,atlasComparison:{sourceLesson,references,indexScope:index.catalogSource,identityVerified:false},candidates,unresolved,publication:{status:"review_required",automatic:false},notes:["Типы предложены по совпадениям слов в OCR/речи, а не распознаны по 3D-геометрии видео.","Размеры из текста не считаются подтверждёнными измерениями. При отсутствии однозначных размеров используются явно помеченные размеры шаблона.","Угол симметричного V-fold принят 90° для шаблона. Угол исходника не измерен.","Проверка движка не доказывает соответствие видео, непрерывную бесколлизионность или физическую собираемость.","Произвольные многодетальные, асимметричные и неизвестные механизмы остаются без реконструкции."]};
}
export function fixturePlan(E,index){
 const evidence={source:{name:"CONTROL FIXTURE — not video",duration:1,interval:1},coverage:{verified:true},textStatus:{ocr:"simulated",speech:"simulated"},segments:[{index:1,start:0,end:1,captions:[{start:0,end:1,text:"V-fold rectangle width 86 mm height 48 mm"}],speech:[]}]};
 const p=makeDraftPlan(evidence,E,index);p.mode="synthetic-control-no-api";p.notes.unshift("Синтетический пример, не результат распознавания видео.");return p;
}
export function patternGeometry(result){
 const d=result.development;
 // Only supported simple symmetric profiles: the bottom edge is [0,0]–[W,0].
 if(d.poly[0][0]!==0||d.poly[0][1]!==0||d.poly[1][0]!==d.W||d.poly[1][1]!==0||d.tabs.length!==2)throw Error("Unsupported net topology");
 const t=d.tabs.slice().sort((a,b)=>a.p[0][0]-b.p[0][0]);
 const outline=[t[0].p[0],...t[0].p.slice(2).reverse(),t[0].p[1],...t[1].p.slice(2).reverse(),t[1].p[1],...d.poly.slice(2)];
 return {outline,tabs:t.map(x=>x.p),folds:[...d.folds.map(([a,b])=>[[d.fold,a],[d.fold,b]]),...t.map(x=>[x.p[0],x.p[1]])]};
}
export function placedPattern(result){
 if(!result.passed)throw Error("Engine checks failed");
 const geometry=patternGeometry(result),b=result.bounds,pl=result.print.pages[0][0];
 const at=([x,y])=>pl.rotated?[pl.x+y-b.minY,pl.y+x-b.minX]:[pl.x+x-b.minX,pl.y+b.maxY-y];
 return {width:297,height:210,outline:geometry.outline.map(at),tabs:geometry.tabs.map(p=>p.map(at)),folds:geometry.folds.map(p=>p.map(at))};
}
export function svgPattern(result){
 const g=placedPattern(result),pts=p=>p.map(q=>q.map(x=>Number(x.toFixed(4))).join(",")).join(" ");
 return '<svg xmlns="http://www.w3.org/2000/svg" width="297mm" height="210mm" viewBox="0 0 297 210"><rect width="297" height="210" fill="white"/>'+g.tabs.map(p=>'<polygon points="'+pts(p)+'" fill="#e8e8e8"/>').join("")+'<polygon points="'+pts(g.outline)+'" fill="none" stroke="black" stroke-width=".25"/>'+g.folds.map(p=>'<polyline points="'+pts(p)+'" fill="none" stroke="#3366bb" stroke-width=".25" stroke-dasharray="2 1.5"/>').join("")+'<path d="M 8 200 h 50" stroke="black" stroke-width=".25"/><text x="8" y="198" font-size="3" fill="black">50 mm / Print 100%</text></svg>';
}
export function svgMount(result){
 const pts=p=>p.map(([x,y])=>(148.5+x).toFixed(4)+","+(105-y).toFixed(4)).join(" ");
 return '<svg xmlns="http://www.w3.org/2000/svg" width="297mm" height="210mm" viewBox="0 0 297 210"><rect x=".3" y=".3" width="296.4" height="209.4" fill="white" stroke="#888" stroke-width=".25"/><path d="M148.5 0 V210" stroke="#3366bb" stroke-width=".25" stroke-dasharray="2 1.5"/>'+result.mount.map(p=>'<polygon points="'+pts(p)+'" fill="#ddd" stroke="black" stroke-width=".25"/>').join("")+'</svg>';
}
export function patternPDF(result){
 const g=placedPattern(result),s=72/25.4,num=x=>Number(x.toFixed(5)),pt=([x,y])=>num(x*s)+" "+num((210-y)*s),path=(p,close)=>pt(p[0])+" m "+p.slice(1).map(q=>pt(q)+" l").join(" ")+(close?" h":"");
 const stream="0.25 w\n0.92 g\n"+g.tabs.map(p=>path(p,true)+" f").join("\n")+"\n0 G "+path(g.outline,true)+" S\n0.2 0.4 0.75 RG [5 4] 0 d\n"+g.folds.map(p=>path(p,false)+" S").join("\n")+"\n[] 0 d 0 G "+path([[8,200],[58,200]],false)+" S\nBT /F1 8 Tf "+pt([8,198])+" Td (50 mm / Print 100%) Tj ET\n";
 const obj=["","<< /Type /Catalog /Pages 2 0 R >>","<< /Type /Pages /Kids [3 0 R] /Count 1 >>","<< /Type /Page /Parent 2 0 R /MediaBox [0 0 "+num(297*s)+" "+num(210*s)+"] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>","<< /Length "+stream.length+" >>\nstream\n"+stream+"endstream","<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
 let pdf="%PDF-1.4\n",offsets=[0];for(let i=1;i<obj.length;i++){offsets.push(pdf.length);pdf+=i+" 0 obj\n"+obj[i]+"\nendobj\n";}
 const xref=pdf.length;return pdf+"xref\n0 "+obj.length+"\n0000000000 65535 f \n"+offsets.slice(1).map(x=>String(x).padStart(10,"0")+" 00000 n \n").join("")+"trailer\n<< /Size "+obj.length+" /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF\n";
}
export function poseSVG(pose){
 const faces=pose.groups.flatMap(g=>g.faces),points=faces.flatMap(f=>f.p),project=([x,y,z])=>[x*.9+y*.38,-z*.95+y*.27+x*.18],pp=points.map(project);
 const lo=[Math.min(...pp.map(p=>p[0])),Math.min(...pp.map(p=>p[1]))],hi=[Math.max(...pp.map(p=>p[0])),Math.max(...pp.map(p=>p[1]))];
 const scale=Math.min(300/Math.max(1,hi[0]-lo[0]),185/Math.max(1,hi[1]-lo[1]));
 const pts=p=>p.map(q=>{const [x,y]=project(q);return ((x-(lo[0]+hi[0])/2)*scale+180).toFixed(2)+","+((y-(lo[1]+hi[1])/2)*scale+115).toFixed(2)}).join(" ");
 const depth=f=>f.p.reduce((sum,[x,y,z])=>sum+x*.2-y*.6+z*.4,0)/f.p.length;
 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 230" width="360" height="230"><rect width="360" height="230" fill="white"/>'+faces.slice().sort((a,b)=>depth(a)-depth(b)).map(f=>'<polygon points="'+pts(f.p)+'" fill="'+(f.role?.includes("glue")?"#dedede":"#f4d04e")+'" stroke="#333" stroke-width=".8" stroke-linejoin="round"/>').join("")+'</svg>';
}
export function assemblyHTML(result){
 const pose=a=>result.poses.find(p=>p.angle===a);
 return '<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Motion Lab · V-fold draft</title><style>body{font:16px system-ui;max-width:760px;margin:24px auto;padding:12px}svg{width:100%;height:auto;max-height:340px}section{border-top:1px solid #bbb;padding:12px}button{padding:10px}</style><h1>Assembly Cinema · черновик</h1><p>Геометрия шаблона из движка. Не подтверждённая реконструкция видео. Печатать выкройку в масштабе 100%.</p><section><h2>1. Вырезать деталь</h2>'+svgPattern(result)+'<p>Рез по чёрной внешней линии. Пунктир — сгиб. Серые области — клеевые клапаны.</p></section><section><h2>2. Сформировать центральный сгиб и клапаны</h2>'+poseSVG(pose(90))+'</section><section><h2>3. Разметить склейку на раскрытой основе A4</h2>'+svgMount(result)+'<p>Серые области показывают позиции клапанов, рассчитанные в открытом состоянии. Перед склейкой проверьте бумажный макет.</p></section><section><h2>4. Проверить раскрытие и закрытие</h2><input id="angle" type="range" min="0" max="12" value="6"><output id="label">90°</output><div id="view"></div><script>const frames='+JSON.stringify(result.poses.slice(0,13).map(p=>poseSVG(p)))+';const slider=document.getElementById("angle"),view=document.getElementById("view"),label=document.getElementById("label");function draw(){view.innerHTML=frames[+slider.value];label.textContent=15*+slider.value+"°"}slider.oninput=draw;draw();</script><p>Положения рассчитаны движком с шагом 15°. Это не непрерывная проверка столкновений.</p></section></html>';
}

// The artifacts are generated before the job is marked done, then kept in IndexedDB.
export function attachArtifacts(plan,E){
 for(const c of plan.candidates){
  if(!c.checks.passed)continue;
  try{const r=draftProject(E,c.type,c.params,c.id);if(!r.passed)throw Error("Engine validation changed");c.artifacts={"studio.json":JSON.stringify(r.project,null,2),"motion.json":JSON.stringify({unit:"mm",poses:r.poses,validation:r.validation}),"pattern-A4.svg":svgPattern(r),"pattern-A4.pdf":patternPDF(r),"mount-A4.svg":svgMount(r),"assembly.html":assemblyHTML(r),"validation.json":JSON.stringify(c.checks,null,2)};}
  catch(e){delete c.artifacts;c.status="artifact_generation_failed";c.artifactError=e.message;}
 }
 plan.artifactVersion=1;return plan;
}
export function indexOnly(plan){return {...plan,candidates:plan.candidates.map(({artifacts,...c})=>({...c,files:Object.keys(artifacts||{})}))};}
