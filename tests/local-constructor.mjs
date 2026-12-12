import assert from "node:assert/strict";
import "../dist/studio-engine-local.js";
import {draftProject,fixturePlan,makeDraftPlan,placedPattern,patternPDF,assemblyHTML} from "../dist/local-constructor.mjs";
import {atlasIndex} from "../dist/local-atlas-index.mjs";
const E=globalThis.PaperStudioEngine;
for(const type of ["v","triangle","ellipse"]){const r=draftProject(E,type,{width:86,height:48});assert.equal(r.passed,true);assert.equal(r.poses.length,25);assert.ok(placedPattern(r).outline.every(([x,y])=>x>=8-1e-6&&x<=289+1e-6&&y>=8-1e-6&&y<=202+1e-6));assert.ok(patternPDF(r).includes("/MediaBox [0 0 841.88976 595.27559]"));assert.ok(assemblyHTML(r).includes("const frames="));}
assert.equal(fixturePlan(E,atlasIndex).candidates[0].params.width,86);
const sample=text=>({source:{name:"unknown"},coverage:{verified:true},segments:[{index:1,captions:[{text,start:0,end:1}]}]});
assert.equal(makeDraftPlan(sample("cut paper"),E,atlasIndex).candidates.length,0);
assert.equal(makeDraftPlan(sample("V-fold triangle width 900 mm height 48 mm"),E,atlasIndex).candidates.length,0);
assert.equal(makeDraftPlan(sample("V-fold rectangle triangle"),E,atlasIndex).unresolved.length,1);
console.log("Local draft pipeline: 3 templates, 75 poses, actual-size PDF, unknown/oversize/ambiguity gates passed.");
