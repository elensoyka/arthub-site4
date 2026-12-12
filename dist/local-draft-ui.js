import "./studio-engine-local.js";
import {makeDraftPlan,fixturePlan,draftProject,svgPattern,svgMount,patternPDF,poseSVG,assemblyHTML,attachArtifacts,indexOnly} from "./local-constructor.mjs";
import {time} from "./media.js";
import {putJob,rows} from "./store.js";
import {atlasIndex} from "./local-atlas-index.mjs";
const E=window.PaperStudioEngine;
const el=(tag,text)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=text;return x};
export function buildLocalDraft(evidence){return attachArtifacts(makeDraftPlan(evidence,E,atlasIndex),E)}
function loadZip(){if(window.JSZip)return Promise.resolve();return new Promise((resolve,reject)=>{const script=el("script");script.src="./vendor/jszip.js";script.onload=resolve;script.onerror=()=>reject(Error("Не удалось открыть локальный ZIP-модуль."));document.head.append(script)})}
export function openLocalDraft(job,{modal,body,linkBlob},fixture=false){
 modal(fixture?"Контрольный цикл · бесплатно":"Черновики для Atlas · бесплатно");
 let plan;
 try{plan=fixture?attachArtifacts(fixturePlan(E,atlasIndex),E):job.localDraft?.artifactVersion===1&&job.localDraft.engine?.commit===atlasIndex.commit?job.localDraft:buildLocalDraft(job.research)}catch(e){body.append(el("p",e.message));return}
 if(!fixture){job.localDraft=plan;void putJob(job).catch(()=>{});}
 body.append(el("p","$0 API · Локальная обработка. "+(fixture?"Синтетический V-fold, не видео.":"Черновики предложены по словам из всей расшифровки. Это не визуальное распознавание и не проверенное соответствие уроку.")),el("p","Кандидатов: "+plan.candidates.length+" · Неоднозначных записей: "+plan.unresolved.length+" · Публикация: только после проверки."));
 if(plan.atlasComparison.references.length)body.append(el("p","Справочные варианты из Atlas (частичный индекс): "+plan.atlasComparison.references.map(r=>"№"+r.lesson+" "+r.label.split("|")[0]).join("; ")));
 if(!fixture&&job.research.visualTimeline){const v=job.research.visualTimeline;body.append(el("p","Визуальная шкала: "+v.scanned+" / "+v.expected+" кадров · "+v.keyframes.length+" ключевых моментов · "+v.changes.length+" заметных изменений. Это сравнение пикселей, а не определение типа механизма."));}
 if(!plan.candidates.length)body.append(el("p","Нет однозначной текстовой подсказки для поддерживаемого V-fold. Геометрия не выдумывается. Можно скачать пакет доказательств или отдельно проверить контрольную модель."));
 body.append(linkBlob(new Blob([JSON.stringify(indexOnly(plan),null,2)],{type:"application/json"}),"atlas-draft-index.json","Скачать индекс черновиков"));
 for(const c of plan.candidates){
  const section=el("section");section.style.borderTop="1px solid #999";section.style.padding="12px 0";
  section.append(el("h3",c.type+" · "+c.params.width+" × "+c.params.height+" мм"),el("p",(c.dimensionBasis==="text_reported_dimensions_unverified"?"Размеры названы в тексте, не измерены.":"Размеры шаблонные, не измерены по видео.")+" Угол V-fold 90° — предположение. "+(c.checks.passed?"Проверки движка пройдены.":"Движок обнаружил препятствие.")));
  if(c.evidence?.length)section.append(el("p","Основание: "+time(c.evidence[0].start,true)+" · "+c.evidence[0].text));
  if(c.artifacts){
   const r=draftProject(E,c.type,c.params,c.id),slider=el("input"),label=el("p"),view=el("div");
   slider.type="range";slider.min=0;slider.max=12;slider.value=6;slider.setAttribute("aria-label","Раскрытие модели");
   const draw=()=>{const p=r.poses[+slider.value];label.textContent=p.angle+"° · рассчитанная геометрия шаблона";view.innerHTML=poseSVG(p);view.querySelector("svg").style.maxWidth="100%"};
   slider.oninput=draw;draw();section.append(label,slider,view);
   const downloads=el("div");downloads.style.display="flex";downloads.style.flexWrap="wrap";downloads.style.gap="8px";
   downloads.append(linkBlob(new Blob([c.artifacts["studio.json"]],{type:"application/json"}),c.id+"-studio.json","Скачать для Studio"),linkBlob(new Blob([c.artifacts["pattern-A4.pdf"]],{type:"application/pdf"}),c.id+"-A4.pdf","PDF 1:1"),linkBlob(new Blob([c.artifacts["assembly.html"]],{type:"text/html;charset=utf-8"}),c.id+"-assembly.html","Assembly Cinema"));
   section.append(downloads);
  }
  body.append(section);
 }
 const zipButton=el("button","Скачать весь пакет черновиков · ZIP");zipButton.className="primary";const msg=el("p");body.append(zipButton,msg);
 zipButton.onclick=async()=>{zipButton.disabled=true;try{await loadZip();const z=new JSZip();z.file("atlas-draft-index.json",JSON.stringify(indexOnly(plan),null,2));if(!fixture)z.file("lesson-evidence.json",JSON.stringify(job.research,null,2));
 for(const c of plan.candidates){if(!c.artifacts)continue;const f=z.folder(c.id);for(const [name,content] of Object.entries(c.artifacts))f.file(name,content);}
 if(!fixture){
  const keys=job.research.visualTimeline?.keyframes||[],limit=32;
  const chosen=keys.length>limit?Array.from({length:limit},(_,i)=>keys[Math.round(i*(keys.length-1)/(limit-1))]):keys;
  const manifest=[];
  for(const k of chosen){const frame=(await rows("frames",job.id,k.n,k.n))[0];if(!frame?.blob)continue;const name="evidence-preview/frame-"+String(k.n+1).padStart(5,"0")+".jpg";z.file(name,await frame.blob.arrayBuffer());manifest.push({...k,file:name});}
  z.file("evidence-preview/index.json",JSON.stringify({selection:"up to 32 representative keyframes; full originals available in regular exports",frames:manifest},null,2));
 }
 const blob=await z.generateAsync({type:"blob",compression:"STORE"});msg.textContent="Пакет готов. Черновики не опубликованы.";body.append(linkBlob(blob,"motion-lab-atlas-drafts.zip","Скачать ZIP"));
 }catch(e){msg.textContent=e.message}finally{zipButton.disabled=false}};
}
