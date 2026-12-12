import assert from "node:assert/strict";
import {signatureDistance,selectEvidence} from "../dist/visual-timeline.mjs";
const rgb=value=>new Uint8Array(32*24*3).fill(value);
assert.equal(signatureDistance(rgb(0),rgb(255)),1);
const a=Array.from({length:61},(_,n)=>({n,t:n*2,signature:rgb(n<25?0:n<50?60:140)}));
const r=selectEvidence(a);assert.equal(r.keyframes[0].n,0);assert.equal(r.keyframes.at(-1).n,60);assert.deepEqual(r.changes.map(c=>c.after),[25,50]);assert.ok(r.keyframes.some(x=>x.n===24));assert.ok(r.keyframes.some(x=>x.n===49));console.log("Local scene change and start/end coverage passed.");
