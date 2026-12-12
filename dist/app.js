import {waitForReturn,runStage,rememberRun,pendingRun,recoveryKind,createScreenKeeper} from "./background.mjs";
import {icon,icons} from "./icons.js";
import {getJob,listJobs,putJob,rows,saveText,transact} from "./store.js";
import {time,bound,eventOnce,seekTo,decoder,releaseVideo,drawFrame,jpeg,createOcr} from "./media.js?v=10";
import {captionImage} from "./caption-image.js?v=10";
import {inspectExport,makeExport,srt} from "./export.js?v=9";
import {packageLesson,lessonPlan} from "./chatgpt-export.mjs";
import {openAIAnalysis} from "./ai-analysis.js";
import {samplingPlan,auditCoverage,researchManifest} from "./research-pipeline.mjs?v=9";
import {saveCapturedFrame,saveOcrFrame} from "./store.js";
import {buildLocalDraft,openLocalDraft} from "./local-draft-ui.js";
import {scanVisualTimeline} from "./visual-timeline.mjs?v=10";
const $=id=>document.getElementById(id), player=$("player"),dialog=$("dialog"),body=$("dialogBody");
function element(tag,text,cls){const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(cls)node.className=cls;return node;}
function btn(text,fn,cls){const b=element("button",text,cls);b.onclick=()=>Promise.resolve(fn()).catch(showError);return b;}
let hiddenStart=null,hiddenCount=0,readyAway=false,lastStatus="",progressValue=0;
const titleBase=document.title;
function status(text){
  lastStatus=text;
  if(!document.hidden)$("status").textContent=text;
}
const keepScreen=createScreenKeeper(navigator.wakeLock,state=>{
  $("screenInfo").textContent=state==="held"?"Экран остаётся включённым, пока видна вкладка.":state==="unavailable"?
    "Браузер не разрешил удерживать экран включённым.":"Только при видимой вкладке. Увеличивает расход батареи.";
});
function syncScreen(){void keepScreen(!!controller&&$("keepScreen").checked&&!document.hidden);}
$("keepScreen").onchange=syncScreen;
function units(){return (job?.frames||0)+(job?.ocrDone||0);}
function updateProgress(n,total,text){
  progressValue=n/total;
  if(!document.hidden)$("progress").value=progressValue;
  status(text);
}
function activity(text){$("backgroundInfo").textContent=text;}
function showResults(){
  document.querySelector(".results").scrollIntoView({behavior:"smooth",block:"start"});
}
function onVisibility(){
  syncScreen();
  if(document.hidden){
    if(controller&&hiddenStart===null)hiddenStart=units();
    return;
  }
  if(hiddenStart!==null){hiddenCount+=Math.max(0,units()-hiddenStart);hiddenStart=null;}
  if(readyAway){
    readyAway=false;rememberRun(null);
    activity("Урок готов. Обработка завершилась в фоне, можно скачать ZIP.");
    showResults();
  }else if(controller){
    activity(hiddenCount?"Во время сворачивания обработка продолжалась. Прогресс сохранён.":"Обработка продолжается с сохранённого места.");
  }
  $("status").textContent=lastStatus;
  $("progress").value=progressValue;
  void render().catch(showError);
}
document.addEventListener("visibilitychange",onVisibility);
document.addEventListener("resume",onVisibility);
window.addEventListener("pageshow",e=>{if(e.persisted)onVisibility();});
const backgroundHint="При сворачивании работа продолжится, пока это разрешает браузер.";
function beginRun(id){
  hiddenCount=0;hiddenStart=document.hidden?units():null;readyAway=false;
  progressValue=0;rememberRun(id);syncScreen();
  activity("Фоновая обработка включена. Прогресс сохраняется на устройстве.");
  document.title="Обработка · "+titleBase;
}
function endRun(complete){
  syncScreen();
  readyAway=complete&&document.hidden;
  if(!readyAway)rememberRun(null);
  document.title=complete?"Готово · "+titleBase:titleBase;
  activity(complete&&hiddenCount?"Обработка продолжалась в фоне. Урок готов.":backgroundHint);
}
let lastRender=0;
function refreshProgress(){
  if(document.hidden)return;
  const now=performance.now();
  if(now-lastRender<650)return;
  lastRender=now;
  // Rendering thumbnails must never be a prerequisite for the next frame.
  void render().catch(showError);
}
async function backgroundStage(stage,ac,params){
  const id=job.id;
  try{
    return await runStage(stage,job,{...params,signal:ac.signal});
  }catch(error){
    if(ac.signal.aborted||error.name==="QuotaExceededError")throw error;
    // A missing codec, nested worker, or OffscreenCanvas must not lose work.
    return null;
  }finally{
    if(stage!=="timeline"){
      const saved=await getJob(id);
      if(!saved)throw Error("Не удалось восстановить обработку из истории.");
      job=saved;
    }
  }
}

function showError(e){const message=e?.name==="QuotaExceededError"?"Свободная память браузера закончилась. Экспортируйте сохранённые кадры и освободите место в истории.":e?.message||String(e);status(message);if(dialog.open)body.append(element("p",message));}
let source,job,controller,opening=false,tab="frames",page=0,renderVersion=0,gridUrls=[],dialogUrls=[],exporting=false,sourceLoad,presetTimer;
const pageSize=12;
const demoURL=new URL("./media/lesson.mp4",import.meta.url).href;
const inputs=["interval","ocr","lang","area","cropTop","cropBottom","speech","voiceLang"];
const frameTitles={frames:"Кадры появятся здесь",captions:"Субтитров пока нет",voice:"Расшифровки пока нет"};
const hints={frames:"Запустите извлечение для деморолика или откройте своё видео.",captions:"Включите OCR и выберите область с видимым текстом.",voice:"Для расшифровки включите «Речь в аудио» в настройках."};
const subrange=()=>({bottom:[.70,1],middle:[.30,.72],top:[0,.42],all:[0,1],custom:[+$("cropTop").value/100,+$("cropBottom").value/100]})[$("area").value];
function options(){const [top,bottom]=subrange();return {interval:+$("interval").value,ocr:$("ocr").checked,lang:$("lang").value,area:$("area").value,top,bottom,speech:$("speech").checked,voiceLang:$("voiceLang").value};}
function fingerprint(o){return ["coverage-v2",source.key,o.interval,o.ocr?o.lang:"off",o.ocr?o.top:0,o.ocr?o.bottom:0,o.speech?o.voiceLang:"off"].join("|");}
function loadOptions(o){
  $("interval").value=o.interval;$("ocr").checked=o.ocr;$("lang").value=o.lang;$("area").value=o.area;$("cropTop").value=o.top*100;$("cropBottom").value=o.bottom*100;$("speech").checked=o.speech;$("voiceLang").value=o.voiceLang;syncOptions();
}
function syncOptions(){
  $("ocrFields").hidden=!$("ocr").checked;$("customArea").hidden=!$("ocr").checked||$("area").value!=="custom";$("speechFields").hidden=!$("speech").checked;
  $("topVal").textContent=$("cropTop").value+"%";$("bottomVal").textContent=$("cropBottom").value+"%";
}
function showCrop(){
  clearTimeout(presetTimer);const box=$("roi");if(!$("ocr").checked||!player.videoWidth){box.hidden=true;return;}
  const stage=$("stage"),s=Math.min(stage.clientWidth/player.videoWidth,stage.clientHeight/player.videoHeight),w=player.videoWidth*s,h=player.videoHeight*s,[a,b]=subrange();
  Object.assign(box.style,{left:(stage.clientWidth-w)/2+"px",width:w+"px",top:((stage.clientHeight-h)/2+h*a)+"px",height:h*(b-a)+"px"});box.hidden=false;presetTimer=setTimeout(()=>box.hidden=true,2800);
}
function syncUi(){
  const running=!!controller;
  for(const id of [...inputs,"history","backDemo"])$(id).disabled=running||opening;
  for(const id of ["file","fileAny","resumeFile"])$(id).disabled=running;
  $("fileLimit").textContent=running?"Чтобы выбрать другое видео, приостановите обработку.":"Без установленного лимита · обработка на устройстве";
  const resumeOnly=!source&&!!job&&!job.complete&&!opening&&!running&&!canFinishSaved();
  $("start").hidden=resumeOnly;
  $("resumePick").hidden=!resumeOnly;
  $("start").disabled=opening||(!source&&!job)||exporting;
  $("start").querySelector("span").textContent=running?"Приостановить":!source&&job?.complete?"Показать результаты":!source&&canFinishSaved()?"Продолжить обработку":!source&&job?"Выбрать исходное видео":job&&!job.complete&&source&&job.id===fingerprint(options())?"Продолжить обработку":job?.complete&&job?.coverage?.verified&&source&&job.id===fingerprint(options())?"Показать результаты":"Извлечь кадры";
  $("chatgptExport").disabled=$("export").disabled=running||opening||!job?.frames||exporting;
  $("aiAnalyze").disabled=running||!job?.coverage?.verified||exporting;
  $("researchPackage").disabled=running||!job?.research||exporting;
  $("localDraft").disabled=running||!job?.research?.coverage?.verified||exporting;
  $("localFixture").disabled=running||exporting;
  const info=$("coverageInfo");info.hidden=!job;
  const engines=[];
  if(job?.captureEngine)engines.push("Кадры — "+({webcodecs:"WebCodecs в отдельном потоке",native:"видеоплеер",mixed:"WebCodecs и видеоплеер"})[job.captureEngine]);
  if(job?.ocrEngine)engines.push("Субтитры — "+(job.ocrEngine==="worker"?"фоновый OCR":"совместимый режим OCR"));
  $("engineInfo").textContent=engines.join(". ");
  $("engineInfo").hidden=!engines.length;
  if(job){const plan=lessonPlan(job);info.textContent="Кадры: "+job.frames+" / "+plan.count+" · видео "+time(job.duration)+" · "+(job.coverage?.verified?"вся сетка времени проверена, последний кадр "+time(job.coverage.last,true):plan.legacy&&job.complete?"таймкоды будут проверены при экспорте":"полнота ещё не подтверждена")+(job.textNotes?.length?" · "+job.textNotes.join(" · "):"");}
  document.querySelectorAll("[data-tab]").forEach(b=>{b.querySelector("b").textContent=job?.[b.dataset.tab]||0;b.setAttribute("aria-selected",String(b.dataset.tab===tab));});
}
function releaseDialogUrls(){
  const urls=dialogUrls.splice(0);
  setTimeout(()=>urls.forEach(u=>URL.revokeObjectURL(u)),30000);
}
function modal(title){
  releaseDialogUrls();$("dialogTitle").textContent=title;body.replaceChildren();
  if(!dialog.open)dialog.showModal();
  dialog.scrollTop=0;
}
function linkBlob(blob,name,label){const url=URL.createObjectURL(blob);dialogUrls.push(url);const a=element("a",label);a.href=url;a.download=name;a.className="primary";return a;}
dialog.addEventListener("close",()=>{if(!dialog.open)releaseDialogUrls()});
$("close").onclick=()=>dialog.close();
$("help").onclick=()=>{modal("Как работать с записью");for(const s of ["1. Нажмите «Открыть видео» и выберите видео любого размера, который поддерживает ваш браузер и устройство. Большие файлы обрабатываются порциями. Сохраняйте исходник для продолжения. Можно открыть MP4, MOV или WebM из галереи или файлов на телефоне и iPad. Запись должна воспроизводиться в этом браузере.","2. Включите субтитры в кадре и укажите язык. Если YouTube занимает часть экрана, выберите «Настроить…» и ограничьте область двумя ползунками.","3. Запустите извлечение. Интервал задаёт и частоту OCR. Для коротких реплик выберите одну секунду. Можно свернуть вкладку. Если система приостановит браузер, обработка продолжится при возврате. Не закрывайте вкладку до завершения.","4. Просмотрите результаты и исправьте текст нажатием «Править». Чтобы передать урок целиком, нажмите «Скачать весь урок для ChatGPT · ZIP» в результатах. В архив войдут все извлечённые кадры с выбранным интервалом и распознанный текст. Прикрепите ZIP к сообщению в чате.","История хранится в этом браузере. После перезагрузки экстрактор восстановит прерванную обработку. Для оставшихся кадров или аудио может понадобиться тот же файл. «Не гасить экран» работает только на видимой странице. Для речи при первом использовании понадобится около 65–70 МБ загрузки. Модель работает на устройстве."])body.append(element("p",s));};
$("workspaceNav").onclick=()=>{dialog.close();window.scrollTo({top:0,behavior:"smooth"})};
async function showHistory(){
  modal("История на устройстве");const jobs=(await listJobs()).sort((a,b)=>b.updated-a.updated);
  if(!jobs.length)body.append(element("p","Здесь будут сохранённые сеансы обработки."));
  for(const j of jobs){const box=element("div");const b=btn(j.name,async()=>{
    dialog.close();waitingForFile=null;rememberRun(null);job=j;if(source?.key!==j.key){if(source&&!source.demo)URL.revokeObjectURL(source.url);source=null;releaseVideo(player);player.removeAttribute("poster");$("filename").textContent=j.name;$("meta").textContent="Сохранённый сеанс";$("demoBadge").textContent="История";$("backDemo").hidden=false;}
    loadOptions(j.options);page=0;tab="frames";status(j.complete?"Урок можно скачать в разделе «Результаты».":canFinishSaved()?"Можно продолжить без исходного видео.":"Для продолжения откройте исходный файл.");await render();document.querySelector(".results").scrollIntoView({behavior:"smooth"});
  },"record");b.append(element("small",j.frames+" кадров · "+time(j.duration)+" · "+new Date(j.updated).toLocaleString("ru")));box.append(b);
  box.append(btn("Удалить сеанс",()=>{modal("Удалить сеанс?");body.append(element("p","Кадры и текст этого сеанса будут удалены из браузера."),btn("Удалить",async()=>{
    await transact(["jobs","frames","captions","voice"],"readwrite",s=>{s("jobs").delete(j.id);const range=IDBKeyRange.bound([j.id,0],[j.id,Number.MAX_SAFE_INTEGER]);for(const k of ["frames","captions","voice"])s(k).delete(range)});if(job?.id===j.id){job=null;await render();}await showHistory();},"outlined"),btn("Отмена",showHistory));},"linkish"));body.append(box);}
}
$("history").onclick=()=>showHistory().catch(showError);
async function render(){
  if(document.hidden)return;
  const revision=++renderVersion;const container=$("items");syncUi();
  const j=job,kind=tab,count=j?.[kind]||0;
  const list=count?await rows(kind,j.id,page*pageSize,(page+1)*pageSize-1):[];
  if(revision!==renderVersion||document.hidden)return;
  container.replaceChildren();gridUrls.forEach(u=>URL.revokeObjectURL(u));gridUrls=[];
  if(!list.length){const empty=element("div",undefined,"empty");const i=element("i");i.innerHTML=icon(({frames:"image",captions:"cc",voice:"mic"})[kind]);empty.append(i,element("strong",frameTitles[kind]),element("small",hints[kind]));container.append(empty);}
  else if(kind==="frames"){const grid=element("div",undefined,"framegrid");for(const f of list){const u=URL.createObjectURL(f.blob);gridUrls.push(u);const b=btn("",()=>{modal("Кадр · "+time(f.t,true));const img=element("img",undefined,"dialogimg");img.src=u;img.alt="Кадр "+time(f.t);const opts=element("div",undefined,"dialogopts");opts.append(linkBlob(f.blob,"frame-"+f.n+".jpg","Скачать JPEG"));if(source)opts.append(btn("Перейти к кадру",()=>{dialog.close();player.currentTime=f.t;player.scrollIntoView({block:"center",behavior:"smooth"})},"outlined"));body.append(img,opts);});const img=element("img");img.loading="lazy";img.alt="Кадр "+(f.n+1);img.src=u;b.append(img,element("span",time(f.t,true)));grid.append(b);}container.append(grid);}
  else for(const r of list){const row=element("div",undefined,"textrow");const edit=btn("Править",()=>{modal("Текст · "+time(r.start));const area=element("textarea",undefined,"edittext");area.value=r.text;body.append(area,btn("Сохранить",async()=>{await saveText(kind,{...r,text:area.value.trim()});dialog.close();await render();},"primary"));});edit.disabled=!!controller;row.append(element("time",time(r.start)),element("p",r.text),edit);container.append(row);}
  $("pagination").hidden=count<=pageSize;$("pageinfo").textContent="Страница "+(page+1)+" из "+Math.ceil(count/pageSize)+" · "+(count?page*pageSize+1:0)+"–"+Math.min(count,(page+1)*pageSize)+" из "+count;$("prev").disabled=page===0;$("next").disabled=(page+1)*pageSize>=count;
}
document.querySelectorAll("[data-tab]").forEach(b=>b.onclick=()=>{tab=b.dataset.tab;page=0;render().catch(showError)});
$("prev").onclick=()=>{page--;render().catch(showError)};$("next").onclick=()=>{page++;render().catch(showError)};
function clock(){const t=Number.isFinite(player.duration)?player.duration:0;$("clock").textContent=time(player.currentTime);$("seek").max=t||1;$("seek").value=player.currentTime||0;$("duration").textContent=time(t);}
function playUi(){const paused=player.paused;$("play").innerHTML=icon(paused?"play":"pause");$("play").setAttribute("aria-label",paused?"Воспроизвести":"Пауза");$("stagePlay").hidden=!paused||!source;}
player.ontimeupdate=clock;player.ondurationchange=clock;player.onplay=player.onpause=player.onended=playUi;
async function play(){if(!source)return;if(player.paused)await player.play();else player.pause();}
$("play").onclick=$("stagePlay").onclick=()=>play().catch(showError);player.onclick=()=>play().catch(showError);
$("seek").oninput=()=>{if(source&&!opening)player.currentTime=+$("seek").value;};
$("full").onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else if(player.requestFullscreen)await player.requestFullscreen();else if(player.webkitEnterFullscreen)player.webkitEnterFullscreen();else status("Полный экран недоступен в этом браузере.");}catch(e){showError(e);}};
function fileNotice(text,isError=false){
  $("fileNotice").textContent=text;
  $("fileNotice").dataset.error=String(isError);
}
function sizeLabel(bytes){
  const gigabytes=bytes>=1_000_000_000;
  return (bytes/(gigabytes?1_000_000_000:1_000_000)).toLocaleString("ru",{maximumFractionDigits:2})+(gigabytes?" ГБ":" МБ");
}
async function openSource(file,wanted=null){
  if(controller)return;
  if(file && !file.size){
    const reason="Файл пуст. Выберите исходную запись.";
    fileNotice(file.name+" · "+reason,true);
    return;
  }
  rememberRun(null);document.title=titleBase;activity(backgroundHint);
  sourceLoad?.abort();
  const load=new AbortController();
  sourceLoad=load;
  opening=true;
  const old=source;
  const demo=!file;
  const name=file?.name||"Бумажный веер";
  const candidate={name,demo,file,url:demo?demoURL:URL.createObjectURL(file),key:demo?"demo-1":[file.name,file.size,file.lastModified].join(":")};
  source=candidate;
  job=null;page=0;tab="frames";
  status("");
  fileNotice(file?"Открываю "+name+" · "+sizeLabel(file.size)+"…":"");
  $("filename").textContent=name;
  $("meta").textContent=file?"Чтение сведений о видео…":"Демонстрационный ролик";
  $("demoBadge").textContent=demo?"Демо":"Ваш файл";
  $("backDemo").hidden=demo;
  void render().catch(showError);
  player.pause();
  try{
    const wait=eventOnce(player,"loadedmetadata",file?120000:18000,load.signal);
    if(demo)player.poster="./media/poster.jpg";else player.removeAttribute("poster");
    player.src=candidate.url;player.load();await wait;
    if(!Number.isFinite(player.duration)){
      const done=eventOnce(player,"seeked",60000,load.signal);
      player.currentTime=1e10;
      await done;await seekTo(player,0,load.signal);
    }
    if(!player.videoWidth||!player.videoHeight)throw Error("В файле не найдена видеодорожка, которую может воспроизвести этот браузер.");
    if(!(player.duration>0)||!Number.isFinite(player.duration))throw Error("Не удалось определить длительность видео.");
    $("meta").textContent=[demo?"Демонстрационный ролик":"Исходное видео",player.videoWidth+" × "+player.videoHeight,time(player.duration),file?sizeLabel(file.size):"MP4"].join(" · ");
    if(demo)await seekTo(player,4.07,load.signal);
    if(file)fileNotice(name+" · "+sizeLabel(file.size)+" · готово к извлечению");
    if(wanted && wanted.key===candidate.key){
      job=wanted;loadOptions(job.options);
    }else{
      // History lookup is independent of media decoding.
      const saved=await bound(getJob(fingerprint(options())),4000,"Браузер медленно открывает историю.").catch(()=>null);
      if(load.signal.aborted)return;
      job=saved;
      if(wanted)status("Открыт другой файл. Можно начать новый сеанс.");
    }
    if(job)status(job.complete&&job.coverage?.verified?"Результаты восстановлены из истории.":"Готово к продолжению или проверке сохранённых кадров.");
    clock();
  }catch(e){
    if(load.signal.aborted)return;
    releaseVideo(player);
    if(!candidate.demo)URL.revokeObjectURL(candidate.url);
    source=null;
    $("backDemo").hidden=false;
    $("meta").textContent="Не удалось открыть видео";
    if(file)fileNotice(name+" · "+e.message,true);
    showError(e);
  }finally{
    if(old&&!old.demo)URL.revokeObjectURL(old.url);
    if(!load.signal.aborted){
      opening=false;sourceLoad=null;playUi();await render();
    }
  }
}
const pickerIds=["file","fileAny","resumeFile"];
function readSelection(input){
  const selected=input.files[0];
  if(!selected)return;
  const wanted=!source?job:null;
  input.value="";
  const resume=waitingForFile;
  openSource(selected,wanted).then(()=>{
    if(resume&&job?.id===resume&&source?.file===selected){
      waitingForFile=null;return launch();
    }
    if(source?.file===selected)waitingForFile=null;
  }).catch(showError);
}
for(const id of pickerIds){
  $(id).addEventListener("change",event=>readSelection(event.currentTarget));
}
$("backDemo").onclick=()=>openSource(null).catch(showError);
const stage=$("stage");stage.ondragover=e=>{e.preventDefault();if(!controller)$("dropHint").hidden=false;};stage.ondragleave=()=>$("dropHint").hidden=true;stage.ondrop=e=>{e.preventDefault();$("dropHint").hidden=true;const f=e.dataTransfer.files[0];if(f)openSource(f).catch(showError);};
for(const id of inputs)$(id).addEventListener("input",async()=>{
  if(id==="cropTop")$("cropTop").value=Math.min(+$("cropTop").value,+$("cropBottom").value-2);if(id==="cropBottom")$("cropBottom").value=Math.max(+$("cropBottom").value,+$("cropTop").value+2);
  syncOptions();if(["area","cropTop","cropBottom","ocr"].includes(id))showCrop();
  if(source){const key=fingerprint(options());const j=await getJob(key).catch(()=>null);if(controller||!source||key!==fingerprint(options()))return;job=j;page=0;status("");await render();}
});
function report(job,n,total,compact){const plan=samplingPlan(job.duration,job.options.interval);updateProgress(n,total,"Этап 1/3 · "+(compact?"Малые фрагменты · ":"")+"Кадр "+n+" из "+total+" · "+time(plan.at(n-1),true)+" / "+time(job.duration,true));}
async function savedCanvas(blob){
  const url=URL.createObjectURL(blob);try{const img=new Image();img.src=url;await img.decode();const canvas=document.createElement("canvas");canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;canvas.getContext("2d",{willReadFrequently:true}).drawImage(img,0,0);return canvas}finally{URL.revokeObjectURL(url)}
}
async function captureAll(ac,plan,file){
  let compact=(navigator.deviceMemory||4)<=4||file.size>80*1048576;
  let cap=compact?1600:2160;
  const total=plan.count,opts=job.options;
  status("Открываю видео для фоновой обработки…");
  await backgroundStage("capture",ac,{file,cap,progress:({n,updated})=>{
    job.frames=n;job.updated=updated;job.captureEngine="webcodecs";
    report(job,n,total,compact);refreshProgress();
  }});
  if(job.frames===total||ac.signal.aborted)return;
  // Native player fallback for codecs, edit lists and long still frames that
  // cannot be sampled accurately in the worker. Resume at the first unsaved n.
  let v;
  job.captureEngine=job.frames&&job.captureEngine==="webcodecs"?"mixed":"native";
  try{
    for(let n=job.frames;n<total&&!ac.signal.aborted;n++){
      const t=plan.at(n);let saved=false,lastError;
      for(let attempt=0;attempt<3&&!saved&&!ac.signal.aborted;attempt++){
        let canvas;
        try{
          if(!v)v=await decoder(source.url,ac.signal);
          if(Math.abs(v.duration-job.duration)>.25)throw Error("Декодер сообщает другую длительность видео.");
          await seekTo(v,t,ac.signal);
          if(Math.abs(v.currentTime-t)>Math.min(.3,opts.interval/2))throw Error("Не удалось перейти к нужному таймкоду.");
          canvas=drawFrame(v,cap);
          const w=canvas.width,h=canvas.height,blob=await jpeg(canvas);
          if(!ac.signal.aborted)await saveCapturedFrame(job,{n,t,end:plan.end(n),actualTime:v.currentTime,blob,w,h});
          saved=true;
        }catch(e){
          lastError=e;if(v){releaseVideo(v);v=null;}
          if(e.name==="QuotaExceededError")throw e;
          if(ac.signal.aborted)break;
          cap=Math.max(880,Math.floor(cap*.75));compact=true;
          status("Повтор кадра "+(n+1)+" · "+time(t,true)+" / "+time(job.duration,true));
        }finally{if(canvas)canvas.width=canvas.height=1;}
      }
      if(ac.signal.aborted)break;
      if(!saved&&document.hidden){
        // Some mobile video elements cannot seek while hidden. Wait only
        // after native retries failed, then retry the same unsaved frame.
        await waitForReturn(ac.signal);n--;continue;
      }
      if(!saved)throw Error("Остановлено на "+time(t,true)+". "+(lastError?.message||"Ошибка декодирования")+". Кадры сохранены. Нажмите «Продолжить обработку».");
      report(job,n+1,total,compact);refreshProgress();
    }
  }finally{if(v)releaseVideo(v);}
}
async function readSubtitles(ac,plan){
  const opts=job.options,total=plan.count;
  status("Этап 2/3 · Распознаю субтитры на устройстве…");
  function tick(n){
    updateProgress(n,total,"Этап 2/3 · OCR "+n+" из "+total+" · "+time(plan.at(n-1),true));
    refreshProgress();
  }
  await backgroundStage("ocr",ac,{progress:({n,updated,captions})=>{
    job.ocrDone=n;job.updated=updated;job.captions=captions;job.ocrEngine="worker";tick(n);
  }});
  if(ac.signal.aborted||job.ocrDone===total)return;
  const engine=await createOcr(opts.lang);
  try{
    job.ocrEngine="compatible";
    for(let n=job.ocrDone||0;n<total&&!ac.signal.aborted;n++){
      const [f]=await rows("frames",job.id,n,n);
      let canvas,crop;
      try{
        canvas=await savedCanvas(f.blob);crop=captionImage(canvas,opts);
        const {data}=await bound(engine.recognize(crop),90000,"OCR не завершился вовремя.");
        if(ac.signal.aborted)break;
        await saveOcrFrame(job,f,data.confidence>=30?data.text.trim():"");
      }finally{if(canvas)canvas.width=canvas.height=1;if(crop)crop.width=crop.height=1;}
      tick(n+1);
    }
  }finally{await engine.terminate().catch(()=>{});}
}
async function compareImages(ac){
  const tick=(n,total)=>updateProgress(n,total,"Локальное сравнение изображений "+n+" из "+total);
  return await backgroundStage("timeline",ac,{progress:({n})=>tick(n,job.frames)})||
    await scanVisualTimeline(job,rows,{signal:ac.signal,onProgress:tick});
}
async function processJob(restored=null){
  if(controller||(!source&&!restored)||opening)return;
  const opts=restored?.options||options(),id=restored?.id||fingerprint(opts);
  if(job?.complete&&job?.coverage?.verified&&job.id===id){showResults();return;}
  const ac=new AbortController();controller=ac;player.pause();$("roi").hidden=true;$("progressBox").hidden=false;$("progress").value=0;
  syncUi();beginRun(id);
  let finished=false;
  try{
    const existing=await getJob(id);
    if(!existing&&!source)throw Error("Сеанс больше не доступен в истории.");
    if(existing?.complete&&existing.coverage?.verified){
      job=existing;finished=true;status("Урок уже обработан. Можно скачать ZIP.");showResults();return;
    }
    job=existing||{id,key:source.key,name:source.name,options:opts,duration:player.duration,frames:0,captions:0,voice:0,ocrDone:0,speechTime:0,updated:Date.now()};
    if(source&&Math.abs(job.duration-player.duration)>.25)throw Error("Длительность исходника изменилась. Откройте исходный файл снова.");
    job.complete=false;job.textNotes=[];await putJob(job);
    const plan=samplingPlan(job.duration,opts.interval),total=plan.count;
    let file=source?.file;
    if(source?.demo)file=await (await fetch(demoURL,{signal:ac.signal})).blob();
    if(job.frames<total&&!ac.signal.aborted)await captureAll(ac,plan,file);
    if(ac.signal.aborted){status("Приостановлено. Кадры сохранены.");return;}
    status("Проверяю все таймкоды…");
    const audit=await auditCoverage(job,rows);job.coverage={...audit,frames:undefined};await putJob(job);
    if(!audit.verified)throw Error("Проверка не пройдена. Сохранено "+audit.seen+" из "+total+" кадров. Проверьте сеанс в истории.");
    if(opts.ocr&&(job.ocrDone||0)<total&&!ac.signal.aborted){
      try{await readSubtitles(ac,plan);}
      catch(e){if(!ac.signal.aborted)job.textNotes.push("OCR неполный. "+e.message+". Кадры сохранены.");}
    }

    if(opts.speech&&!job.speechDone&&!ac.signal.aborted){
      let pending=[];
      try{const {transcribe}=await import("./speech.js?v=10");const f=file;
        await transcribe(f,{language:opts.voiceLang,startTime:job.speechTime,signal:ac.signal,onProgress:s=>status("Этап 3/3 · "+s),onSegment:r=>pending.push(r),onCheckpoint:async end=>{
          const next={...job,voice:job.voice+pending.length,speechTime:end,updated:Date.now()};await transact(["jobs","voice"],"readwrite",s=>{pending.forEach((r,i)=>s("voice").put({...r,job:id,n:job.voice+i}));s("jobs").put(next)});Object.assign(job,next);pending=[];refreshProgress();
        }});
        if(!ac.signal.aborted){job.speechDone=true;await putJob(job);}
      }catch(e){if(e.message.includes("нет звуковой дорожки")){job.audioNote=e.message;job.speechDone=true;await putJob(job);}else if(!ac.signal.aborted)job.textNotes.push("Речь неполная: "+e.message+". Кадры сохранены.");}
    }
    if(!ac.signal.aborted){
      status("Формирую пакет исследования всего урока…");
      const [cc,voice]=await Promise.all([rows("captions",id),rows("voice",id)]);
      job.research=researchManifest(job,audit,cc,voice);
      if(!job.visualTimeline?.complete){try{job.visualTimeline=await compareImages(ac);}catch(e){if(ac.signal.aborted){await putJob(job);status("Приостановлено. Кадры и текст сохранены.");return;}job.textNotes.push("Визуальная шкала неполна: "+e.message);}}
      if(job.visualTimeline)job.research.visualTimeline=job.visualTimeline;
      try{job.localDraft=buildLocalDraft(job.research);job.research.stages.interpretation="local_text_hints_only";job.research.stages.atlasComparison="partial_reference_index";job.research.stages.geometry=job.localDraft.candidates.length?"template_drafts":"no_supported_candidates";job.research.stages.kinematics=job.localDraft.candidates.length?"sampled_template_checks":"not_run";const ready=job.localDraft.candidates.filter(c=>c.artifacts).length;job.research.stages.print=ready?"draft_a4_ready":"not_run";job.research.stages.assemblyCinema=ready?"draft_cinema_ready":"not_run";job.research.stages.publication="review_required";}catch(e){job.textNotes.push("Черновики: "+e.message);delete job.localDraft;}
      job.complete=audit.verified&&(!opts.ocr||job.ocrDone===total)&&(!opts.speech||job.speechDone)&&!!job.visualTimeline?.complete;
      job.updated=Date.now();await putJob(job);
      finished=job.complete;
      status((job.complete?"Готово. ":"Кадры готовы, один из дополнительных этапов неполный. ")+job.frames+" из "+total+" кадров · последний "+time(audit.last,true)+" / "+time(job.duration,true)+" · "+job.research.segments.length+" фрагментов · пакет исследования сохранён · черновиков с файлами: "+(job.localDraft?.candidates.filter(c=>c.artifacts).length||0)+". "+job.textNotes.join(" "));
    }else{await putJob(job);status("Приостановлено. Результаты сохранены.");}
  }catch(e){if(ac.signal.aborted)status("Приостановлено. Результаты сохранены.");else showError(e);}
  finally{
    controller=null;endRun(finished);$("progressBox").hidden=true;await render();
  }
}
function launch(restored=null){
  if(controller||opening||(!source&&!restored))return;
  const key=restored?.id||fingerprint(options());
  const start=()=>processJob(restored).catch(showError);
  if(!navigator.locks)return start();
  return navigator.locks.request("motion-lab:"+key,{ifAvailable:true},async lock=>{
    if(!lock){status("Этот сеанс уже обрабатывается в другой вкладке.");return;}
    if(restored?job?.id===key:source&&fingerprint(options())===key)await start();
  }).catch(showError);
}
$("start").onclick=()=>{
  if(controller){
    rememberRun(null);controller.abort();status("Завершаю текущую операцию…");return;
  }
  if(!source&&job?.complete){showResults();return;}
  launch(!source&&canFinishSaved()?job:null);
};

function canFinishSaved(){
  return job&&!job.complete&&job.id.startsWith("coverage-v2|")&&recoveryKind(job,lessonPlan(job).count)==="stored";
}
let waitingForFile=null;
async function restoreTab(){
  const id=pendingRun();
  if(!id){await openSource(null);return;}
  const saved=await getJob(id).catch(()=>null);
  if(source||opening||controller)return;
  if(!saved){rememberRun(null);await openSource(null);return;}
  const kind=recoveryKind(saved,lessonPlan(saved).count);
  job=saved;loadOptions(saved.options);
  if(kind==="demo"){
    await openSource(null,saved);
    if(job?.id===id&&source?.demo)await launch();
    return;
  }
  releaseVideo(player);player.removeAttribute("poster");playUi();
  $("filename").textContent=saved.name;$("demoBadge").textContent="История";
  $("meta").textContent="Сохранённый сеанс · "+time(saved.duration);$("backDemo").hidden=false;
  if(kind==="ready"){
    rememberRun(null);status("Готово. Восстановлены все результаты урока.");await render();showResults();return;
  }
  if(kind==="stored"){
    status("Все кадры сохранены. Продолжаю без исходного видео…");
    await render();await launch(saved);return;
  }
  waitingForFile=id;
  status("Браузер перезагрузил вкладку. Выберите «"+saved.name+"», чтобы автоматически продолжить с сохранённого места.");
  await render();
}

if(!location.hostname.endsWith("motion-lab-video-extractor.pages.dev"))$("aiAnalyze").parentElement.hidden=true;
$("aiAnalyze").onclick=()=>{if(job?.coverage?.verified)openAIAnalysis(job,{modal,body,linkBlob,dialog});};
$("localDraft").onclick=()=>{if(job?.research)openLocalDraft(job,{modal,body,linkBlob});};
$("localFixture").onclick=()=>openLocalDraft(null,{modal,body,linkBlob},true);
$("researchPackage").onclick=()=>{
  if(!job?.research)return;const j=job,r=j.research;modal("Пакет исследования · бесплатно");
  body.append(element("p",r.coverage.seen+" / "+r.coverage.expected+" кадров · "+r.segments.length+" фрагментов · "+time(r.coverage.last,true)+" / "+time(r.source.duration,true)),element("p","Этот пакет содержит всю временную шкалу, ссылки на кадры, текст и список этапов. Он не содержит выдуманных 3D-моделей. Кредиты API не расходуются."),linkBlob(new Blob([JSON.stringify(r,null,2)],{type:"application/json"}),"motion-lab-lesson-evidence.json","Скачать JSON всего урока"),btn($("chatgptExport").textContent,exportForChatGPT,"outlined"));
  const list=element("div");for(const s of r.segments){list.append(element("p","Фрагмент "+s.index+" · "+time(s.start,true)+"–"+time(s.end,true)+" · "+s.frames.length+" кадров"+(s.keywordHints.length?" · слова: "+s.keywordHints.join(", "):"")));}body.append(list);
};
async function exportForChatGPT(allowPartialSpeech=false){
  if(!job?.frames||exporting||controller||opening)return;
  const j=job,ac=new AbortController();
  exporting=true;syncUi();
  modal("Весь урок для ChatGPT");
  const message=element("p","Проверяю сохранённые кадры и текст…");
  message.setAttribute("role","status");
  const bar=element("progress");bar.max=j.frames;bar.value=0;
  bar.setAttribute("aria-label","Подготовка архива");
  const stop=()=>ac.abort();
  dialog.addEventListener("close",stop,{once:true});
  body.append(message,bar,element("p","Архив собирается на устройстве. Дождитесь скачивания файла."),btn("Отменить",()=>{stop();dialog.close()},"outlined"));
  try{
    const prepare=async()=>{
      const saved=await getJob(j.id);
      if(!saved||saved.updated!==j.updated)throw Error("Сеанс изменился. Откройте его заново в истории.");
      return packageLesson(saved,{read:rows,srt,signal:ac.signal,allowPartialSpeech,progress:(done,total,label)=>{
        bar.value=done;message.textContent=label+" · "+done+" из "+total;
      }});
    };
    const out=navigator.locks?await navigator.locks.request("motion-lab:"+j.id,{ifAvailable:true},lock=>{
      if(!lock)throw Error("Урок обрабатывается в другой вкладке. Дождитесь завершения.");
      return prepare();
    }):await prepare();
    if(ac.signal.aborted||!dialog.open||!body.contains(message))return;
    const download=linkBlob(out.blob,out.name,"Скачать ZIP ещё раз");
    const size=(out.blob.size/1048576).toLocaleString("ru",{maximumFractionDigits:2});
    const stats=element("p",(out.partialSpeech?"Расшифровка речи неполная · ":"Весь урок · ")+time(0)+" – "+time(j.duration,true)+" · "+size+" МБ");
    const counts=element("p","Кадры — "+out.frames+" · Фрагменты — "+out.segments+" · Субтитры — "+(j.options.ocr?out.captions:"отключены")+" · Речь — "+(j.options.speech?out.speech:"отключена"));
    const prompt="Прочитай START-HERE.md и разбери весь урок по всем фрагментам, включая последние кадры. Укажи таймкоды.";
    const copy=btn("Скопировать задание",async()=>{
      try{await navigator.clipboard.writeText(prompt);copy.textContent="Задание скопировано";}
      catch{const range=document.createRange();range.selectNodeContents(text);const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);copy.textContent="Скопируйте выделенный текст";}
    },"outlined");
    const text=element("p",prompt,"prompt");
    $("dialogTitle").textContent="Архив готов";
    const actions=element("div",undefined,"dialogopts");actions.append(copy,download);
    body.replaceChildren(stats,counts,element("p","Прикрепите файл "+out.name+" к сообщению в ChatGPT и добавьте задание."),text,actions,
      element("p","Если загрузка не началась, нажмите «Скачать ZIP ещё раз». Архив содержит все извлечённые кадры и распознанный текст. Исходное видео остаётся у вас.","downloadHint"));
    download.click();
  }catch(e){
    if(!ac.signal.aborted&&dialog.open&&body.contains(message)){
      $("dialogTitle").textContent="Архив пока не готов";
      body.replaceChildren(element("p",e.message||String(e)),btn("Вернуться к уроку",()=>dialog.close(),"outlined"));
      if(e.code==="SPEECH_PENDING")body.append(btn("Скачать с неполной расшифровкой речи",()=>exportForChatGPT(true),"exportopt"));
    }
  }finally{
    dialog.removeEventListener("close",stop);exporting=false;syncUi();
  }
}
$("chatgptExport").onclick=()=>exportForChatGPT();

$("export").onclick=async()=>{
  if(!job||exporting)return;
  const j=job;modal("Экспорт результатов");
  const actions=element("div");body.append(actions);
  const msg=element("p","Проверяю сохранённые кадры…");msg.setAttribute("role","status");actions.append(msg);
  try{
    const plan=await inspectExport(j,rows,lessonPlan(j));
    if(!body.contains(actions))return;
    const statusText=plan.processingComplete
      ?(plan.framesComplete?"Обработка завершена.":"Обработка завершена, но часть кадров не найдена.")
      :"Обработка не завершена.";
    actions.prepend(element("p",statusText+" Сохранено "+plan.storedFrames+" из "+plan.expectedFrames+" кадров."));
    msg.textContent="";
    const result=element("div",undefined,"dialogopts");
    const controls=element("div");
    const part=element("select");part.setAttribute("aria-label","Часть экспорта");
    const parts=plan.parts.filter(p=>p.storedFrames>0);
    parts.forEach(p=>{
      const o=element("option",p.part+" / "+plan.parts.length+" · "+time(p.range[0])+"–"+time(p.range[1])+" · кадры "+p.firstFrame+"–"+p.lastFrame+(p.storedFrames<p.lastFrame-p.firstFrame+1?" (с пропусками)":""));
      o.value=p.part-1;part.append(o);
    });
    async function prepare(kind,track){
      if(exporting)return;
      exporting=true;syncUi();const p=Number(part.value);
      controls.querySelectorAll("button,select").forEach(node=>node.disabled=true);
      result.replaceChildren();msg.textContent="Подготовка файла…";
      try{
        const out=await makeExport(j,kind,p,track,info=>msg.textContent="Подготовка файла · "+info,plan);
        if(!dialog.open||!body.contains(actions))return;
        msg.textContent="Готово: "+out.name;
        const partIndex=parts.findIndex(x=>x.part===p+1),next=parts[partIndex+1];
        const oldUrls=dialogUrls.splice(0);
        setTimeout(()=>oldUrls.forEach(u=>URL.revokeObjectURL(u)),5000);
        result.append(linkBlob(out.blob,out.name,"Скачать файл"));
        if(next&&(kind==="zip"||kind==="pdf"))result.append(btn("Подготовить следующую часть",async()=>{
          part.value=next.part-1;await prepare(kind,track);
        },"outlined"));
      }catch(e){msg.textContent=e?.message||String(e);}
      finally{exporting=false;syncUi();controls.querySelectorAll("button,select").forEach(node=>node.disabled=false);}
    }
    const add=(title,sub,kind,track)=>{
      const b=btn(title,()=>prepare(kind,track),"exportopt");
      b.append(element("small",sub));controls.append(b);
    };
    const chat=btn($("chatgptExport").textContent,exportForChatGPT,"exportopt");
    chat.append(element("small","Все извлечённые кадры, текст и фрагменты в одном архиве"));
    controls.append(chat);
    if(plan.wholeZipAvailable){
      add(plan.framesComplete&&plan.processingComplete?"Все кадры · один ZIP":"Все сохранённые кадры · один ZIP",
        plan.storedFrames+" кадров, таймкоды и карта покрытия","zip-all");
    }else if(plan.storedFrames){
      controls.append(element("p","Для единого архива используйте кнопку выше. Отдельные части можно скачать ниже."));
    }
    if(parts.length){
      if(plan.parts.length>1)controls.append(element("p","Экспорт по частям"),part);
      add("Выбранная часть · ZIP","JPEG, текст, SRT и JSON с таймкодами","zip");
      add("Выбранная часть · PDF","A4 · один кадр с таймкодом и текстом на странице","pdf");
    }
    add("Карта покрытия сеанса · JSON","Сколько кадров сохранено, границы частей и недостающие интервалы","index");
    for(const [track,title] of [["captions","Субтитры OCR"],["voice","Речь Whisper"]])if(j[track]){
      add(title+" · SRT","Текст с таймкодами","srt",track);
      add(title+" · TXT","Текст для редактирования","txt",track);
    }
    actions.append(controls,result,msg);
  }catch(e){msg.textContent=e?.message||String(e);}
};
icons();syncOptions();render().catch(showError);
const earlySelection=pickerIds.map($).find(input=>input.files.length);
if(earlySelection)readSelection(earlySelection);else restoreTab().catch(showError);
