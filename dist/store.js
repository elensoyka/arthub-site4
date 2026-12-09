const connection = new Promise((resolve,reject)=>{
  const req=indexedDB.open("motion-lab-extractor",1);
  req.onupgradeneeded=()=>{
    const db=req.result;
    db.createObjectStore("jobs",{keyPath:"id"});
    for(const key of ["frames","captions","voice"]) db.createObjectStore(key,{keyPath:["job","n"]});
  };
  req.onsuccess=()=>resolve(req.result);
  req.onerror=()=>reject(req.error);
});
connection.catch(()=>{});
export async function transact(stores,mode,action){
  const db=await connection;
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(stores,mode);
    let result;
    tx.oncomplete=()=>resolve(result?.result);
    tx.onerror=tx.onabort=()=>reject(tx.error||Error("Запись в память браузера прервана."));
    try{result=action(name=>tx.objectStore(name));}catch(e){tx.abort();reject(e);}
  });
}
export const getJob=id=>transact(["jobs"],"readonly",s=>s("jobs").get(id));
export const listJobs=()=>transact(["jobs"],"readonly",s=>s("jobs").getAll());
export const putJob=job=>transact(["jobs"],"readwrite",s=>s("jobs").put(job));
export const rows=(type,job,from=0,to=Number.MAX_SAFE_INTEGER)=>transact([type],"readonly",s=>s(type).getAll(IDBKeyRange.bound([job,from],[job,to])));
export async function saveFrame(job,frame,caption) {
  const text=caption.trim().replace(/[ \t]+/g," ");
  const previous=job.lastCaption;
  const end=Math.min(frame.t+job.options.interval,job.duration);
  const same=!!text && previous?.text===text && previous.nFrame===frame.n-1;
  const cap=text?{job:job.id,n:same?previous.n:job.captions,start:same?previous.start:frame.t,end,text,nFrame:frame.n}:null;
  const next={...job,frames:frame.n+1,captions:job.captions+(cap&&!same?1:0),lastCaption:cap,updated:Date.now()};
  await transact(["jobs","frames","captions"],"readwrite",s=>{
    s("frames").put({...frame,job:job.id});if(cap)s("captions").put(cap);s("jobs").put(next);
  });
  Object.assign(job,next);
}
export async function saveVoice(job,seg){
  const next={...job,voice:job.voice+1,updated:Date.now()};
  await transact(["jobs","voice"],"readwrite",s=>{s("voice").put({...seg,job:job.id,n:job.voice});s("jobs").put(next)});
  Object.assign(job,next);
}
export const saveText=(type,record)=>transact([type],"readwrite",s=>s(type).put(record));
