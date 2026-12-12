import assert from "node:assert/strict";
import {samplingPlan,auditCoverage,researchManifest} from "../dist/research-pipeline.mjs";
for(const [duration,interval] of [[6,2],[30,2],[120,2],[1800,2],[1800,1],[901.123,5],[.05,2],[24.001,2]]){
 const p=samplingPlan(duration,interval),arr=Array.from({length:p.count},(_,n)=>({n,t:p.at(n),actualTime:p.at(n),end:p.end(n),w:1,h:1,blob:{size:10}}));
 assert.equal(p.at(0),0);assert.ok(duration-p.at(p.count-1)<=.101);assert.ok(arr.every((f,i)=>!i||f.t>arr[i-1].t&&f.t-arr[i-1].t<=interval+.001));
 const j={id:"test",name:"test.mp4",duration,frames:p.count,options:{interval,ocr:true,speech:true},ocrDone:p.count,speechDone:true};
 const read=async(_,id,a,b)=>arr.filter(x=>x.n>=a&&x.n<=b);
 const audit=await auditCoverage(j,read);assert.equal(audit.verified,true);assert.equal(audit.seen,p.count);
 const m=researchManifest(j,audit,[],[]);assert.equal(m.segments.flatMap(x=>x.frames).length,p.count);assert.equal(m.segments.at(-1).end,duration);assert.equal(m.stages.publication,"not_run");assert.ok(m.segments.every(s=>s.frames.length<=12));
 const broken=await auditCoverage(j,async(...args)=>(await read(...args)).filter(x=>x.n!==Math.floor(p.count/2)));assert.equal(broken.verified,false);assert.equal(broken.missing.length,1);
}
console.log("8 durations; full grid, tail, chunk coverage, missing frame detection passed.");
