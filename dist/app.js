import {icon,icons} from "./icons.js";
import {getJob,listJobs,putJob,rows,saveFrame,saveText,transact} from "./store.js";
import {time,bound,eventOnce,seekTo,decoder,releaseVideo,drawFrame,jpeg,createOcr} from "./media.js?v=2";
import {captionImage} from "./caption-image.js";
import {makeExport,partSize} from "./export.js";
import {openAIAnalysis} from "./ai-analysis.js";
const $=id=>document.getElementById(id), player=$("player"),dialog=$("dialog"),body=$("dialogBody");
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function element(tag,text,cls){const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(cls)node.className=cls;return node;}
function btn(text,fn,cls){const b=element("button",text,cls);b.onclick=()=>Promise.resolve(fn()).catch(showError);return b;}
function status(text){$("status").textContent=text;}
function showError(e){const message=e?.name==="QuotaExceededError"?"Свободная память браузера закончилась. Экспортируйте сохранённые кадры и освободите место в истории.":e?.message||String(e);status(message);if(dialog.open)body.append(element("p",message));}
let source,job,controller,opening=false,tab="frames",page=0,renderVersion=0,gridUrls=[],dialogUrls=[],exporting=false,sourceLoad,presetTimer;
const pageSize=12;
const demoURL=new URL("./media/lesson.mp4",import.meta.url).href;
const inputs=["interval","ocr","lang","area","cropTop","cropBottom","speech","voiceLang"];
const frameTitles={frames:"Кадры появятся здесь",captions:"Субтитров пока нет",voice:"Расшифровки пока нет"};
const hints={frames:"Запустите извлечение для деморолика или откройте своё видео.",captions:"Включите OCR и выберите область с видимым текстом.",voice:"Для расшифровки включите «Речь в аудио» в настройках."};
const subrange=()=>({bottom:[.70,1],middle:[.30,.72],top:[0,.42],all:[0,1],custom:[+$("cropTop").value/100,+$("cropBottom").value/100]})[$("area").value];
function options(){const [top,bottom]=subrange();return {interval:+$("interval").value,ocr:$("ocr").checked,lang:$("lang").value,area:$("area").value,top,bottom,speech:$("speech").checked,voiceLang:$("voiceLang").value};}
function fingerprint(o){return [source.key,o.interval,o.ocr?o.lang:"off",o.ocr?o.top:0,o.ocr?o.bottom:0,o.speech?o.voiceLang:"off"].join("|");}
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
  $("fileLimit").textContent=running?"Чтобы выбрать другое видео, приостановите обработку.":"До 700 МБ на файл";
  const resumeOnly=!source&&!!job&&!opening;
  $("start").hidden=resumeOnly;
  $("resumePick").hidden=!resumeOnly;
  $("start").disabled=opening||(!source&&!job)||exporting;
  $("start").querySelector("span").textContent=running?"Приостановить":!source&&job?"Выбрать исходное видео":job&&!job.complete&&source&&job.id===fingerprint(options())?"Продолжить обработку":job?.complete&&source&&job.id===fingerprint(options())?"Показать результаты":"Извлечь кадры";
  $("export").disabled=running||!job?.frames||exporting;
  $("aiAnalyze").disabled=running||!job?.frames||exporting;
  document.querySelectorAll("[data-tab]").forEach(b=>{b.querySelector("b").textContent=job?.[b.dataset.tab]||0;b.setAttribute("aria-selected",String(b.dataset.tab===tab));});
}
function modal(title){if(dialog.open)dialog.close();$("dialogTitle").textContent=title;body.replaceChildren();dialog.showModal();}
function linkBlob(blob,name,label){const url=URL.createObjectURL(blob);dialogUrls.push(url);const a=element("a",label);a.href=url;a.download=name;a.className="primary";return a;}
dialog.addEventListener("close",()=>{const urls=dialogUrls.splice(0);setTimeout(()=>urls.forEach(u=>URL.revokeObjectURL(u)),5000)});
$("close").onclick=()=>dialog.close();
$("help").onclick=()=>{modal("Как работать с записью");for(const s of ["1. Нажмите «Открыть видео» и выберите файл до 700 МБ. Можно открыть MP4, MOV или WebM из галереи или файлов на телефоне и iPad. Запись должна воспроизводиться в этом браузере.","2. Включите субтитры в кадре и укажите язык. Если YouTube занимает часть экрана, выберите «Настроить…» и ограничьте область двумя ползунками.","3. Запустите извлечение. Интервал задаёт и частоту OCR. Для коротких реплик выберите одну секунду. Оставьте вкладку открытой.","4. Просмотрите результаты и исправьте текст нажатием «Править». Экспортируйте JPEG, PDF, SRT или архив для Motion Lab.","История хранится в этом браузере. После перезагрузки для продолжения откройте тот же файл. Для речи при первом использовании понадобится около 65–70 МБ загрузки. Модель работает на устройстве."])body.append(element("p",s));};
$("workspaceNav").onclick=()=>{dialog.close();window.scrollTo({top:0,behavior:"smooth"})};
async function showHistory(){
  modal("История на устройстве");const jobs=(await listJobs()).sort((a,b)=>b.updated-a.updated);
  if(!jobs.length)body.append(element("p","Здесь будут сохранённые сеансы обработки."));
  for(const j of jobs){const box=element("div");const b=btn(j.name,async()=>{
    dialog.close();job=j;if(source?.key!==j.key){if(source&&!source.demo)URL.revokeObjectURL(source.url);source=null;releaseVideo(player);player.removeAttribute("poster");$("filename").textContent=j.name;$("meta").textContent="Сохранённый сеанс";$("demoBadge").textContent="История";$("backDemo").hidden=false;}
    loadOptions(j.options);page=0;tab="frames";status(j.complete?"Обработка завершена.":"Для продолжения нужен тот же исходный файл.");await render();
  },"record");b.append(element("small",j.frames+" кадров · "+time(j.duration)+" · "+new Date(j.updated).toLocaleString("ru")));box.append(b);
  box.append(btn("Удалить сеанс",()=>{modal("Удалить сеанс?");body.append(element("p","Кадры и текст этого сеанса будут удалены из браузера."),btn("Удалить",async()=>{
    await transact(["jobs","frames","captions","voice"],"readwrite",s=>{s("jobs").delete(j.id);const range=IDBKeyRange.bound([j.id,0],[j.id,Number.MAX_SAFE_INTEGER]);for(const k of ["frames","captions","voice"])s(k).delete(range)});if(job?.id===j.id){job=null;await render();}await showHistory();},"outlined"),btn("Отмена",showHistory));},"linkish"));body.append(box);}
}
$("history").onclick=()=>showHistory().catch(showError);
async function render(){
  const revision=++renderVersion;const container=$("items");syncUi();
  const j=job,kind=tab,count=j?.[kind]||0;
  const list=count?await rows(kind,j.id,page*pageSize,(page+1)*pageSize-1):[];
  if(revision!==renderVersion)return;
  container.replaceChildren();gridUrls.forEach(u=>URL.revokeObjectURL(u));gridUrls=[];
  if(!list.length){const empty=element("div",undefined,"empty");const i=element("i");i.innerHTML=icon(({frames:"image",captions:"cc",voice:"mic"})[kind]);empty.append(i,element("strong",frameTitles[kind]),element("small",hints[kind]));container.append(empty);}
  else if(kind==="frames"){const grid=element("div",undefined,"framegrid");for(const f of list){const u=URL.createObjectURL(f.blob);gridUrls.push(u);const b=btn("",()=>{modal("Кадр · "+time(f.t,true));const img=element("img",undefined,"dialogimg");img.src=u;img.alt="Кадр "+time(f.t);const opts=element("div",undefined,"dialogopts");opts.append(linkBlob(f.blob,"frame-"+f.n+".jpg","Скачать JPEG"));if(source)opts.append(btn("Перейти к кадру",()=>{dialog.close();player.currentTime=f.t;player.scrollIntoView({block:"center",behavior:"smooth"})},"outlined"));body.append(img,opts);});const img=element("img");img.loading="lazy";img.alt="Кадр "+(f.n+1);img.src=u;b.append(img,element("span",time(f.t,true)));grid.append(b);}container.append(grid);}
  else for(const r of list){const row=element("div",undefined,"textrow");const edit=btn("Править",()=>{modal("Текст · "+time(r.start));const area=element("textarea",undefined,"edittext");area.value=r.text;body.append(area,btn("Сохранить",async()=>{await saveText(kind,{...r,text:area.value.trim()});dialog.close();await render();},"primary"));});edit.disabled=!!controller;row.append(element("time",time(r.start)),element("p",r.text),edit);container.append(row);}
  $("pagination").hidden=count<=pageSize;$("pageinfo").textContent=(page+1)+" / "+Math.ceil(count/pageSize);$("prev").disabled=page===0;$("next").disabled=(page+1)*pageSize>=count;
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
const maxVideoBytes=700_000_000;
function fileNotice(text,isError=false){
  $("fileNotice").textContent=text;
  $("fileNotice").dataset.error=String(isError);
}
function sizeLabel(bytes){
  return (bytes/1_000_000).toLocaleString("ru",{maximumFractionDigits:1})+" МБ";
}
async function openSource(file,wanted=null){
  if(controller)return;
  if(file && (!file.size || file.size>maxVideoBytes)){
    const reason=file.size?"Размер превышает предел 700 МБ.":"Файл пуст. Выберите исходную запись.";
    fileNotice(file.name+" · "+reason,true);
    return;
  }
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
    if(job)status(job.complete?"Результаты восстановлены из истории.":"Готово к продолжению с сохранённого кадра.");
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
  openSource(selected,wanted).catch(showError);
}
for(const id of pickerIds){
  $(id).addEventListener("change",event=>readSelection(event.currentTarget));
}
$("backDemo").onclick=()=>openSource(null).catch(showError);
const stage=$("stage");stage.ondragover=e=>{e.preventDefault();if(!controller)$("dropHint").hidden=false;};stage.ondragleave=()=>$("dropHint").hidden=true;stage.ondrop=e=>{e.preventDefault();$("dropHint").hidden=true;const f=e.dataTransfer.files[0];if(f)openSource(f).catch(showError);};
for(const id of inputs)$(id).addEventListener("input",async()=>{
  if(id==="cropTop")$("cropTop").value=Math.min(+$("cropTop").value,+$("cropBottom").value-2);if(id==="cropBottom")$("cropBottom").value=Math.max(+$("cropBottom").value,+$("cropTop").value+2);
  syncOptions();if(["area","cropTop","cropBottom","ocr"].includes(id))showCrop();
  if(source){const key=fingerprint(options());const j=await getJob(key).catch(()=>null);if(!source||key!==fingerprint(options()))return;job=j;page=0;status("");await render();}
});
function report(job,n,total,compact){$("progress").value=n/total;status((compact?"Малые фрагменты · ":"")+"Кадр "+n+" из "+total+" · "+time(Math.min(n*job.options.interval,job.duration)));}
async function processJob(){
  if(controller){controller.abort();status("Завершаю текущий кадр…");return;}
  if(!source||opening)return;
  if(job?.complete){document.querySelector(".results").scrollIntoView({behavior:"smooth"});return;}
  const opts=options(),id=fingerprint(opts),ac=new AbortController();controller=ac;player.pause();$("roi").hidden=true;
  $("progressBox").hidden=false;$("progress").value=0;syncUi();let v,worker;
  try{
    job=await getJob(id)||{id,key:source.key,name:source.name,options:opts,duration:player.duration,frames:0,captions:0,voice:0,speechTime:0,updated:Date.now()};
    await putJob(job);const total=Math.ceil(job.duration/opts.interval);
    if(job.frames<total){
      v=await decoder(source.url);let compact=(navigator.deviceMemory||4)<=4 || source.file?.size>80*1048576;
      let group=compact?2:8,cap=compact?1600:2160;
      if(opts.ocr){status("Подготовка локального OCR…");worker=await createOcr(opts.lang);}
      for(let n=job.frames;n<total;n++){
        if(ac.signal.aborted)break;const t=n*opts.interval,began=performance.now();await seekTo(v,t);
        let canvas,crop,blob,caption="",w,h;
        try{
          for(;;){try{canvas=drawFrame(v,cap);w=canvas.width;h=canvas.height;blob=await jpeg(canvas);
            if(opts.ocr){crop=captionImage(canvas,opts);const answer=await bound(worker.recognize(crop),90000,"OCR не завершился за отведённое время. Можно продолжить с этого кадра.");caption=answer.data.confidence>=30?answer.data.text.trim():"";}
            break;
          }catch(err){if(cap<=880||!/memory|allocation|out of bounds|памяти|OCR не завершился/i.test(err.message))throw err;
            cap=Math.max(880,Math.floor(cap*.7));group=1;compact=true;status("Снижаю разрешение и повторяю кадр…");
            if(worker){await worker.terminate();worker=await createOcr(opts.lang);}
          }finally{if(canvas)canvas.width=canvas.height=1;if(crop)crop.width=crop.height=1;}}
          await saveFrame(job,{n,t,blob,w,h},caption);
        }finally{blob=null;}
        if(performance.now()-began>1500){group=1;compact=true;}
        report(job,n+1,total,compact);
        if((n+1)%group===0||n+1===total){await render();await sleep(compact?75:15);}
      }
      if(worker){await worker.terminate();worker=null;}releaseVideo(v);v=null;
    }
    if(opts.speech&&!ac.signal.aborted){
      const {transcribe}=await import("./speech.js");const f=source.file||await (await fetch(demoURL)).blob();let pending=[];
      try{await transcribe(f,{language:opts.voiceLang,startTime:job.speechTime,signal:ac.signal,onProgress:status,onSegment:r=>pending.push(r),onCheckpoint:async end=>{
        const next={...job,voice:job.voice+pending.length,speechTime:end,updated:Date.now()};await transact(["jobs","voice"],"readwrite",s=>{pending.forEach((r,i)=>s("voice").put({...r,job:id,n:job.voice+i}));s("jobs").put(next)});Object.assign(job,next);pending=[];await render();
      }});}catch(e){if(!e.message.includes("нет звуковой дорожки"))throw e;job.audioNote=e.message;}
    }
    if(!ac.signal.aborted){job.complete=true;job.updated=Date.now();await putJob(job);status((job.audioNote?job.audioNote+" ":"")+"Готово. Кадров: "+job.frames+" · субтитров: "+job.captions+" · фраз: "+job.voice+".");}
    else status("Приостановлено. Сохранено кадров: "+job.frames+".");
  }catch(e){if(ac.signal.aborted)status("Приостановлено. Результаты сохранены.");else showError(e);}
  finally{if(worker)await worker.terminate().catch(()=>{});if(v)releaseVideo(v);controller=null;$("progressBox").hidden=true;await render();}
}
$("start").onclick=()=>{
  if(controller||!source||job?.complete||!navigator.locks){processJob().catch(showError);return;}
  const key=fingerprint(options());
  navigator.locks.request("motion-lab:"+key,{ifAvailable:true},async lock=>{
    if(!lock){status("Этот сеанс уже обрабатывается в другой вкладке.");return;}
    if(source&&fingerprint(options())===key)await processJob();
  }).catch(showError);
};
$("aiAnalyze").onclick=()=>openAIAnalysis(job,{modal,body,linkBlob,dialog});
$("export").onclick=()=>{
  if(!job)return;const j=job;modal("Экспорт результатов");const count=Math.ceil(j.frames/partSize);const part=element("select");
  if(count>1){body.append(element("p","Для экономии памяти PDF и ZIP разделены на части по "+partSize+" кадра."));for(let i=0;i<count;i++){const o=element("option","Кадры "+(i*partSize+1)+"–"+Math.min(j.frames,(i+1)*partSize));o.value=i;part.append(o);}body.append(part);}
  async function prepare(kind,track){if(exporting)return;exporting=true;syncUi();const p=+part.value||0;
    body.replaceChildren(element("p","Подготовка файла…"));const msg=body.firstChild;
    try{const out=await makeExport(j,kind,p,track,info=>msg.textContent="Подготовка файла · "+info);if(dialog.open){body.replaceChildren(element("p",out.name),linkBlob(out.blob,out.name,"Скачать файл"));}}finally{exporting=false;syncUi();}
  }
  const add=(title,sub,kind,track)=>{const b=btn(title,()=>prepare(kind,track),"exportopt");b.append(element("small",sub));body.append(b);};
  add("Пакет Motion Lab · ZIP","Кадры JPEG, текст, SRT и JSON с таймкодами","zip");add("Листы кадров · PDF","A4 · один кадр с таймкодом и текстом на странице","pdf");
  for(const [track,title] of [["captions","Субтитры OCR"],["voice","Речь Whisper"]])if(j[track]){add(title+" · SRT","Текст с таймкодами","srt",track);add(title+" · TXT","Текст для редактирования","txt",track);}
};
icons();syncOptions();render().catch(showError);
const earlySelection=pickerIds.map($).find(input=>input.files.length);
if(earlySelection)readSelection(earlySelection);else openSource(null).catch(showError);
