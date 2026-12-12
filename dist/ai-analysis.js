import {rows} from "./store.js";
import {time} from "./media.js";
const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n};
async function imageData(blob){const url=URL.createObjectURL(blob);try{const img=new Image();img.src=url;await img.decode();const s=Math.min(1,960/Math.max(img.naturalWidth,img.naturalHeight));const c=el("canvas");c.width=Math.max(1,Math.round(img.naturalWidth*s));c.height=Math.max(1,Math.round(img.naturalHeight*s));c.getContext("2d").drawImage(img,0,0,c.width,c.height);let d=c.toDataURL("image/jpeg",.76);if(d.length>450000)d=c.toDataURL("image/jpeg",.45);c.width=c.height=1;if(d.length>450000)throw Error("Кадр слишком большой.");return d}finally{URL.revokeObjectURL(url)}}
let busy=false;
export function openAIAnalysis(job,{modal,body,linkBlob,dialog}){
  if(!job?.frames)return;modal("ИИ-анализ · Motion Lab");
  const intro=el("p","Выбранные кадры и распознанный текст будут отправлены в OpenAI API. Само видео остаётся на устройстве. Один запрос — максимум 12 кадров; оплачивается из баланса API. Автоматических запросов и повторов нет.");
  const select=el("select");select.style.width="100%";select.setAttribute("aria-label","Фрагмент урока");
  for(let i=0;i<job.frames;i+=12){const option=el("option","Кадры "+(i+1)+"–"+Math.min(i+12,job.frames)+" · "+time(i*job.options.interval));option.value=i;select.append(option)}
  const pass=el("input");pass.type="password";pass.autocomplete="off";pass.maxLength=256;pass.setAttribute("aria-label","Пароль владельца");pass.style.width="100%";
  const consent=el("label");const cb=el("input");cb.type="checkbox";consent.append(cb,document.createTextNode(" Разрешаю отправить выбранный фрагмент в OpenAI."));
  const go=el("button","Анализировать фрагмент");go.className="primary";go.disabled=true;
  const msg=el("p");msg.setAttribute("role","status");const output=el("div");
  const sync=()=>{go.disabled=busy||!cb.checked||pass.value.length<24};cb.onchange=pass.oninput=sync;
  body.append(intro,el("p","Фрагмент урока"),select,el("p","Пароль владельца (не API-ключ)"),pass,consent,go,msg,output);
  go.onclick=async()=>{if(busy||!cb.checked||pass.value.length<24)return;busy=true;sync();select.disabled=pass.disabled=cb.disabled=true;output.replaceChildren();msg.textContent="Подготовка выбранных кадров…";
    try{const first=Number(select.value),last=Math.min(first+11,job.frames-1);const [frames,caps,voice]=await Promise.all([rows("frames",job.id,first,last),rows("captions",job.id),rows("voice",job.id)]);if(!frames.length)throw Error("Нет кадров в этом фрагменте.");
      const from=frames[0].t,until=frames[frames.length-1].t+job.options.interval;const lines=arr=>arr.filter(x=>x.end>from&&x.start<until).map(x=>"["+time(x.start,true)+"] "+x.text).join("\n");const full="OCR:\n"+lines(caps)+"\nРечь:\n"+lines(voice);const transcript=full.length>12000?full.slice(0,11950)+"\n[Текст обрезан по лимиту запроса]":full;
      const images=[];for(const f of frames)images.push({time:f.t,image:await imageData(f.blob)});if(!dialog.open||!body.contains(go))return;msg.textContent="Отправлен один запрос в OpenAI…";
      const res=await fetch("/api/ai-analyze",{method:"POST",headers:{"Content-Type":"application/json","X-Motion-Lab-Password":pass.value},body:JSON.stringify({frames:images,transcript})});const data=await res.json().catch(()=>({error:"Сервер анализа не настроен или недоступен."}));if(!res.ok)throw Error(data.error||"Не удалось выполнить анализ.");if(!dialog.open||!body.contains(go))return;
      msg.textContent=(data.partial?"Отчёт неполный. ":"Готово. ")+(data.usage?.input_tokens!=null?"Вход: "+data.usage.input_tokens+" токенов; выход: "+data.usage.output_tokens+".":"")+" Проверьте фактический расход в OpenAI Usage.";const pre=el("pre",data.report);pre.style.whiteSpace="pre-wrap";pre.style.overflowWrap="anywhere";output.append(pre,linkBlob(new Blob([data.report],{type:"text/plain;charset=utf-8"}),"motion-lab-analysis-"+(first+1)+".md","Скачать отчёт для Atlas"));
    }catch(e){msg.textContent=e.message||"Ошибка анализа."}finally{busy=false;pass.value="";select.disabled=pass.disabled=cb.disabled=false;cb.checked=false;sync()}
  };sync();
}
