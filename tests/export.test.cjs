/* Run with: node --experimental-vm-modules --test tests/export.test.cjs
   For a clean machine install the pinned build assets first (python3 build.py),
   or provide JSZip 3.10.1 on the Node module path. */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const source=path.join(__dirname,'../dist/export.js');
const vendor=path.join(__dirname,'../dist/vendor/jszip.js');
const JSZip=fs.existsSync(vendor)?require(vendor):require('jszip');
const bytes=b=>b.arrayBuffer().then(x=>Buffer.from(x));
const formatting=(t,ms=false)=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')+(ms?'.000':'');
const stored=(n,move=0)=>({n,t:n,blob:new Blob([Buffer.alloc(80,64+move)]),w:170,h:100});
const job=(frames=275,complete=true,id='lesson')=>({id,name:'Flower.mp4',duration:275,frames,complete,options:{interval:1}});
const cc=[{start:36,end:40,text:'Watch the overlap.'},{start:274,end:275,text:'The last sample.'}];
async function harness(frames){
  const read=async(kind,id,from=0,to=Number.MAX_SAFE_INTEGER)=>{
    if(kind==='frames'){assert.ok(to-from<32,'read frame blobs in bounded batches');return frames.filter(f=>f.n>=from&&f.n<=to);}
    return kind==='captions'?cc:[];
  };
  // JSZip's Node build is used to open and checksum actual ZIP bytes. Its
  // browser blob result is simulated using Node Blob at this one boundary.
  function zip(){const z=new JSZip,generate=z.generateAsync.bind(z);
    z.generateAsync=async(o,update)=>new Blob([await generate({...o,type:'nodebuffer'},update)],{type:'application/zip'});
    return z;}
  const context=vm.createContext({Blob,JSZip:zip,document:{createElement:()=>({}),head:{append:el=>queueMicrotask(el.onload)}}});
  const m=new vm.SourceTextModule(fs.readFileSync(source,'utf8'),{context});
  await m.link(async spec=>{
    const [key,val]=spec==='./store.js'?['rows',read]:['time',formatting];
    return new vm.SyntheticModule([key],function(){this.setExport(key,val);},{context});
  });
  await m.evaluate();return m.namespace;
}
const json=x=>JSON.parse(JSON.stringify(x));
async function unpack(result){
  const zip=await JSZip.loadAsync(await bytes(result.blob),{checkCRC32:true});
  return [JSON.parse(await zip.file('lesson.json').async('string')),zip];
}
test('one ZIP for 275 saved frames, including the actual last JPEG and text',async()=>{
  const {inspectExport,makeExport}=await harness(Array.from({length:275},(_,n)=>stored(n)));
  const j=job(),p=await inspectExport(j);
  assert.equal(p.wholeZipAvailable,true);
  assert.equal(p.storedFrames,275);
  assert.equal(p.parts.length,9);
  assert.deepEqual(json(p.parts.at(-1).range),[256,275]);
  const result=await makeExport(j,'zip-all',0,'captions',()=>{},p);
  assert.equal(result.name,'Flower-all.zip');
  const [m,z]=await unpack(result);
  assert.equal(m.frames.length,275);assert.equal(m.coverage.fullLesson,true);
  assert.equal(m.frames[274].time,274);assert.equal(m.frames[274].path,'frames/00275-4-34.000.jpg');
  assert.ok(z.file(m.frames[274].path));assert.equal(z.filter((name,item)=>!item.dir&&name.endsWith('.jpg')).length,275);
  assert.deepEqual(m.captions,cc);
  assert.deepEqual(m.range,[0,275]);
  const [first]=await unpack(await makeExport(j,'zip',0,'captions',()=>{},p));
  assert.deepEqual(first.range,[0,32]);assert.equal(first.frames.length,32);assert.equal(first.coverage.fullLesson,false);
  assert.deepEqual(Object.keys(first.frames[0]),['time','path','width','height']); // old lesson.json record shape
  const [last]=await unpack(await makeExport(j,'zip',8,'captions',()=>{},p));
  assert.deepEqual(last.range,[256,275]);assert.equal(last.frames.length,19);assert.equal(last.frames[18].time,274);
  assert.deepEqual(last.captions,[cc[1]]);
});
test('paused recording exports all saved frames but is not mistaken for all 275',async()=>{
  const {inspectExport,makeExport}=await harness(Array.from({length:32},(_,n)=>stored(n)));
  const j=job(32,false),p=await inspectExport(j);
  const result=await makeExport(j,'zip-all',0,'captions',()=>{},p);
  assert.equal(result.name,'Flower-saved.zip');
  const [m]=await unpack(result);
  assert.equal(m.coverage.fullLesson,false); assert.equal(m.coverage.processingComplete,false);
  assert.equal(m.coverage.storedFrames,32);assert.equal(m.coverage.expectedFrames,275);
  assert.equal(m.coverage.allStoredFrames,true);
  assert.deepEqual(m.coverage.missingRanges,[{firstFrame:33,lastFrame:275,range:[32,275]}]);
  const index=JSON.parse(await (await makeExport(j,'index',0,'captions',()=>{},p)).blob.text());
  assert.deepEqual(index.missingRanges,m.coverage.missingRanges);
});
test('mark a gap inside a completed job, without hiding downstream frames',async()=>{
  const {inspectExport,makeExport}=await harness(Array.from({length:275},(_,n)=>stored(n)).filter(f=>f.n!==33&&f.n!==34&&f.n!==37));
  const j=job(),p=await inspectExport(j);
  const [m]=await unpack(await makeExport(j,'zip-all',0,'captions',()=>{},p));
  assert.equal(m.coverage.processingComplete,true);
  assert.equal(m.coverage.framesComplete,false);
  assert.equal(m.coverage.fullLesson,false);
  assert.equal(m.coverage.exportedFrames,272);assert.equal(m.frames.at(-1).time,274);
  assert.deepEqual(m.coverage.missingRanges.map(x=>x.range),[[33,35],[37,38]]);
});
test('fall back to parts instead of silently truncating oversized full ZIP',async()=>{
  const {inspectExport,makeExport}=await harness(Array.from({length:275},(_,n)=>({...stored(n),blob:{size:300_000}})));
  const j=job(),p=await inspectExport(j);
  assert.equal(p.wholeZipAvailable,false);assert.equal(p.parts.length,9);assert.equal(p.parts[8].storedFrames,19);
  await assert.rejects(makeExport(j,'zip-all',0,'captions',()=>{},p),/слишком большой/);
});

test('fractional 275.6282-second recording retains sample at 275s',async()=>{
  const {inspectExport,makeExport}=await harness(Array.from({length:276},(_,n)=>stored(n)));
  const j={...job(276,true),duration:275.6282},p=await inspectExport(j);
  assert.equal(p.expectedFrames,276);assert.equal(p.parts.length,9);
  const [full]=await unpack(await makeExport(j,'zip-all',0,'captions',()=>{},p));
  assert.equal(full.frames.length,276);assert.equal(full.frames.at(-1).time,275);
  assert.deepEqual(full.range,[0,275.6282]);
  const [last]=await unpack(await makeExport(j,'zip',8,'captions',()=>{},p));
  assert.equal(last.frames.length,20);assert.deepEqual(last.range,[256,275.6282]);
});
