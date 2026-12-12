/* Symmetric V-fold: dimensions in mm; variable included angle between the two glue hinges. */
(function(root){
const param=(key,en,ru,value,min,max,unit='mm')=>({key,en,ru,value,min,max,unit});
const width=param('width','Base length','Длина основания',100,12,600),height=param('height','Height','Высота',65,5,450);
const defs=[
 {id:'atlas',name:['Atlas mechanism','Механизм Atlas'],params:[param('width','Width / uniform scale','Ширина / масштаб',80,5,600),param('height','Height','Высота',80,5,450)]},
 {id:'form',name:['Editable Rectangle','Редактируемый прямоугольник'],params:[width,height,param('morph','Contour','Контур',0,0,300,'%'),param('tilt','Fold orientation','Ориентация сгиба',0,0,90,'°'),param('anchor','Glue offset from spine','Расстояние склейки от корешка',0,0,297),param('glueDepth','Glue flap depth','Глубина склейки',8,1,60),param('lean','Ridge inclination','Наклон гребня',0,-70,70,'°')]},
 {id:'sheet',name:['Creased sheet · no tabs','Лист со сгибом · без склеек'],params:[param('width','Sheet width','Ширина листа',100,12,600),param('height','Spine length','Длина сгиба',100,5,450)]},
 {id:'v',name:['Rectangle','Прямоугольник'],params:[width,height]},
 {id:'upper',name:['Rectangle · top glue tabs','Прямоугольник с верхней склейкой'],params:[width,height,param('glueDepth','Upper glue depth','Глубина верхней склейки',8,2,80)]},
 {id:'triangle',name:['Triangle','Треугольник'],params:[width,height]},
 {id:'ellipse',name:['Half ellipse','Полукруг / полуэллипс'],params:[param('width','Diameter / length','Диаметр / длина',110,12,600),param('height','Vertical radius','Вертикальный радиус',55,5,450)]},
 {id:'arch',name:['Arcade','Арочная форма'],params:[width,height,param('count','Number of arches','Количество арок',3,1,10,''),param('archWidth','Arch width','Ширина арки',22,2,300),param('archHeight','Arch height','Высота арки',32,2,400),param('round','Corner rounding','Скругление углов',100,0,100,'%')]},
 {id:'silhouette',name:['Silhouette / image','Силуэт / изображение'],params:[width,height,param('fold','Fold position','Линия сгиба',50,1,99,'%')]}
];
const MAX_ITEMS=96,POSITION_LIMIT=10000;
const sizes={A5:[210,148],A4:[297,210],A3:[420,297],A2:[594,420]},getDef=t=>defs.find(d=>d.id===t);
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x)),num=(v,d,a,b)=>Number.isFinite(+v)?clamp(+v,a,b):d;
const parameters=(type,p)=>Object.fromEntries((getDef(type)?.params||[]).map(d=>[d.key,d.key==='count'?Math.round(num(p?.[d.key],d.value,d.min,d.max)):num(p?.[d.key],d.value,d.min,d.max)]));
const add=(a,b)=>a.map((x,i)=>x+b[i]),sub=(a,b)=>a.map((x,i)=>x-b[i]),mul=(a,s)=>a.map(x=>x*s),dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),len=a=>Math.hypot(...a),unit=a=>mul(a,1/(len(a)||1));
const tree=[[.36,0],[.64,0],[.64,.30],[.81,.33],[.91,.46],[1,.60],[.94,.73],[.82,.81],[.70,.82],[.65,.95],[.50,1],[.34,.95],[.29,.84],[.16,.82],[.05,.72],[0,.57],[.08,.44],[.20,.35],[.36,.30]];
const cutKinds=['step','angled','single','mouth','curved','nested'];
function normalizeCuts(raw){return (Array.isArray(raw)?raw:[]).slice(0,8).filter(c=>cutKinds.includes(c?.kind)).map(c=>({kind:c.kind,position:num(c.position,50,2,98),span:num(c.span,26,5,90),depth:num(c.depth,45,5,95),mirror:!!c.mirror,inverted:c.inverted!==false}));}
const paperThicknessForGsm=gsm=>Math.round(clamp(Number(gsm)||250,50,800)*.0012*1000)/1000;
function normalize(raw){const used=new Set(),items=(Array.isArray(raw?.items)?raw.items:[]).filter(x=>getDef(x?.type)).slice(0,MAX_ITEMS).map((x,i)=>{
 let id=typeof x.id==='string'&&/^[a-zA-Z0-9_-]{1,64}$/.test(x.id)&&!used.has(x.id)?x.id:'m'+i;while(used.has(id))id+='x';used.add(id);
 const p=parameters(x.type,x.params);if(x.type==='form'&&p.tilt>=89.99&&!p.anchor)p.anchor=p.width/2;const outline=Array.isArray(x.outline)&&x.outline.length>=3&&x.outline.length<=2000&&x.outline.every(q=>Array.isArray(q)&&q.length===2&&q.every(n=>Number.isFinite(n)&&n>=0&&n<=1))?x.outline:null;
 return {id,...(typeof x.groupId==='string'&&/^[a-zA-Z0-9_-]{1,64}$/.test(x.groupId)?{groupId:x.groupId,...(Array.isArray(x.groupPath)&&x.groupPath.length?{groupPath:[...new Set(x.groupPath.filter(id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{1,64}$/.test(id)&&id!==x.groupId))].slice(0,MAX_ITEMS-1)}:{})}:{}),type:x.type,params:p,...(typeof x.name==='string'?{name:x.name.slice(0,100)}:{}),...(x.type==='atlas'?{atlas:{lesson:num(x.atlas?.lesson,1,1,500)|0,variant:num(x.atlas?.variant,0,0,100)|0,w:num(x.atlas?.w,100,1,10000),h:num(x.atlas?.h,100,1,10000),cx:num(x.atlas?.cx,0,-10000,10000),cy:num(x.atlas?.cy,0,-10000,10000),flat:!!x.atlas?.flat}}:{}),...(x.type==='form'?{bonded:x.bonded!==false||!!x.parent}:{ }),...(x.locked===true?{locked:true}:{}),...(Array.isArray(x.creases)&&x.creases.length?{creases:x.creases.slice(0,8).map(c=>num(c,50,5,95))}:{}),...(normalizeCuts(x.cuts).length?{cuts:normalizeCuts(x.cuts)}:{}),y:num(x.y,0,-POSITION_LIMIT,POSITION_LIMIT),parent:typeof x.parent==='string'?x.parent:null,supports:x.type==='sheet'&&Array.isArray(x.supports)?[...new Set(x.supports.filter(s=>typeof s==='string'))].slice(0,3):[],port:typeof x.port==='string'&&/^(ridge|upper-center|(?:base|baseglue|top|glue)-[0-9]+)$/.test(x.port)?x.port:'ridge',reverse:!!x.reverse,vAngle:num(x.vAngle,90,30,150),outline,image:typeof x.image==='string'&&/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(x.image)&&x.image.length<3000000?x.image:null};});
 const by=new Map(items.map(x=>[x.id,x]));for(const x of items){let p=x.parent,seen=new Set([x.id]);while(p){if(!by.has(p)||seen.has(p)){x.parent=null;break}seen.add(p);p=by.get(p).parent}}
 for(const x of items){if(x.type==='atlas'){x.parent=null;x.port='ridge';x.supports=[];}if(!x.parent)x.port='ridge';else if(!portSpecs(by.get(x.parent)).some(p=>p.id===x.port))x.port='ridge';x.supports=x.type==='sheet'&&x.port==='upper-center'?[...new Set([x.parent,...x.supports])].filter(id=>by.get(id)?.type==='upper'&&id!==x.id&&canAttach({items},x.id,id)).slice(0,3):[]}
 const manual=items.find(x=>x.type==='atlas'&&x.atlas?.lesson===90);
 if(manual){manual.locked=true;manual.y=0;manual.reverse=false;manual.params={width:297,height:210};manual.atlas={lesson:90,variant:0,w:297,h:210,cx:0,cy:0,flat:true};}
 return syncFormBonds({version:3,size:manual?'A4':Object.hasOwn(sizes,raw?.size)?raw.size:'A4',paperGsm:Math.round(num(raw?.paperGsm,250,50,800)),paperAuto:raw?.paperAuto===undefined?(!raw?.paperThickness||Math.abs(raw.paperThickness-.3)<.00001):!!raw.paperAuto,paperThickness:raw?.paperAuto===true?paperThicknessForGsm(raw?.paperGsm??250):num(raw?.paperThickness,paperThicknessForGsm(raw?.paperGsm??250),.05,3),items:manual?items.filter(x=>x===manual||!(x.type==='atlas'&&x.atlas?.lesson===90)):items});}
const pTilt=x=>x.params.tilt??0;
const isForm=x=>x?.type==='form',isParallel=x=>isForm(x)&&pTilt(x)>=89.99&&x.port!=='upper-center',isFlat=x=>x?.type==='sheet'||isForm(x)&&pTilt(x)>=89.99&&x.port==='upper-center';
const anchorDistance=x=>Math.max(.001,x.params.anchor||x.params.width/2);
const parallelOpening=x=>isParallel(x)?2*Math.asin(Math.min(1,x.params.width/(2*anchorDistance(x))))*180/Math.PI:180;
// For a standard V ridge, sin(output/2) = sin(beta/2)*sin(input/2).
// A lean rotates the material basis and divides this factor by cos(lean).
// For a parallel insert the corresponding factor is anchor / half-width.
// These factors compose along a ridge chain up to the first taut panel.
function ridgeGain(x){
 if(isFlat(x))return 1;
 if(isParallel(x))return 2*anchorDistance(x)/x.params.width;
 if(x.type==='atlas')return null;
 const lean=formLean(x);
 if(isForm(x)&&pTilt(x)*Math.PI/180>1e-7&&Math.abs(lean)<=1e-7)return null;
 return Math.sin((x.vAngle??90)*Math.PI/360)/(Math.abs(lean)>1e-7?Math.cos(lean):1);
}
function maxOpening(project){
 let limit=180;
 const constrained=[];
 for(const x of project.items){
  if(!isParallel(x))continue;
  if(!x.parent)limit=Math.min(limit,parallelOpening(x));
  else if(x.params.width<2*anchorDistance(x))constrained.push(x);
 }
 if(!constrained.length||hasManualSheet(project))return limit;
 const parts=new Map(project.items.map(x=>[x.id,x]));
 for(const insert of constrained){
  let part=insert,gain=1;
  const seen=new Set([insert.id]);
  while(part.parent){
   if((part.port||'ridge')!=='ridge'||part.supports?.length)break;
   part=parts.get(part.parent);
   if(!part||seen.has(part.id))break;
   seen.add(part.id);
   const ratio=ridgeGain(part);
   if(ratio===null)break;
   gain*=ratio;
   if(!part.parent){
    const bound=insert.params.width/(2*anchorDistance(insert)*gain);
    limit=Math.min(limit,2*Math.asin(Math.min(1,bound))*180/Math.PI);
   }
  }
 }
 return limit;
}
function parallelSection(x,angle){const D=anchorDistance(x),B=x.params.width/2,a=clamp(angle,0,180)*Math.PI/360,horizontal=D*Math.sin(a),base=D*Math.cos(a),lift=Math.sqrt(Math.max(0,B>=D?(B-D)*(B+D)+base*base:(B-horizontal)*(B+horizontal)));return {D,B,a,horizontal,base,lift,peak:base+lift,angle:2*Math.asin(Math.min(1,horizontal/B))*180/Math.PI,infeasible:horizontal>B+1e-7};}
const leanLimit=x=>Math.min(70,89-(x.vAngle??90)/2,Math.atan(Math.max(0,x.params.height-2)/(x.params.width/2))*180/Math.PI);
const formLean=x=>isForm(x)&&pTilt(x)<.01&&x.params.morph<.01?clamp(x.params.lean||0,-leanLimit(x),leanLimit(x))*Math.PI/180:0;
const formTop=x=>isForm(x)&&x.params.tilt<.01&&x.params.morph<.01&&Math.abs(formLean(x))<1e-7;
function contourHeight(t,m){const n=Math.abs(2*t-1),ellipse=Math.sqrt(Math.max(0,1-n*n)),triangle=1-n,concave=1-Math.sqrt(Math.max(0,1-triangle*triangle));
 return m<=100?1+(ellipse-1)*m/100:m<=200?ellipse+(triangle-ellipse)*(m-100)/100:triangle+(concave-triangle)*(m-200)/100;}
function profile(x){
 const p=x.params,W=p.width,H=p.height;let poly,problem='';
 if(isForm(x)){const m=isParallel(x)?0:p.morph;if(m<.001)poly=[[0,0],[W,0],[W,H],[0,H]];else if(Math.abs(m-200)<.001)poly=[[0,0],[W,0],[W/2,H]];else poly=[[0,0],[W,0],...Array.from({length:65},(_,i)=>{const t=(1+Math.cos(Math.PI*i/64))/2;return [W*t,H*contourHeight(t,m)]})];}
 if(x.type==='v'||x.type==='upper'||x.type==='sheet'||x.type==='atlas')poly=[[0,0],[W,0],[W,H],[0,H]];
 if(x.type==='triangle')poly=[[0,0],[W,0],[W/2,H]];
 if(x.type==='ellipse')poly=[[0,0],[W,0],...Array.from({length:63},(_,i)=>{const a=Math.PI*(i+1)/64;return [W/2+W/2*Math.cos(a),H*Math.sin(a)]})];
 if(x.type==='arch'){
  const n=p.count,aw=p.archWidth,ah=p.archHeight,step=W/n,r=Math.min(aw/2,ah)*p.round/100;
  if(aw>step-4||ah>H-4)problem='arch';
  const w=Math.min(aw,Math.max(.1,step-.2)),h=Math.min(ah,H-.1),rr=Math.min(r,w/2,h);
  poly=[[0,0]];for(let i=0;i<n;i++){let l=(i+.5)*step-w/2,R=l+w;poly.push([l,0],[l,h-rr]);if(rr>0){for(let k=1;k<=12;k++){const a=Math.PI-Math.PI/2*k/12;poly.push([l+rr+rr*Math.cos(a),h-rr+rr*Math.sin(a)])}}else poly.push([l,h]);poly.push([R-rr,h]);if(rr>0){for(let k=1;k<=12;k++){const a=Math.PI/2-Math.PI/2*k/12;poly.push([R-rr+rr*Math.cos(a),h-rr+rr*Math.sin(a)])}}else poly.push([R,h]);poly.push([R,0]);}poly.push([W,0],[W,H],[0,H]);
 }
 if(x.type==='silhouette')poly=(x.outline||tree).map(([u,v])=>[u*W,v*H]);
 const fold=W*(x.type==='silhouette'?p.fold/100:.5);
 const lean=formLean(x),slope=Math.tan(lean),offset=Math.max(0,-fold*slope);if(Math.abs(lean)>1e-7){const outer=offset+fold*slope;poly=[[0,outer],[fold,offset],[W,outer],[W,H],[0,H]];}
 return {poly,fold,W,H,problem,lean,slope,offset};
}
const cross2=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
function simplify(poly){let t=poly.filter((p,i)=>i===0||len(sub(p,poly[i-1]))>1e-7);if(t.length>1&&len(sub(t[0],t.at(-1)))<1e-7)t.pop();let changed=true;while(changed&&t.length>3){changed=false;t=t.filter((p,i)=>{if(Math.abs(cross2(t[(i+t.length-1)%t.length],p,t[(i+1)%t.length]))<1e-7){changed=true;return false}return true})}return t;}
function triangles(poly){let q=simplify(poly);let area=q.reduce((s,p,i)=>s+p[0]*q[(i+1)%q.length][1]-p[1]*q[(i+1)%q.length][0],0);if(area<0)q=q.reverse();let result=[],guard=q.length*q.length;while(q.length>3&&guard--){let found=false;for(let i=0;i<q.length;i++){const a=q[(i+q.length-1)%q.length],b=q[i],c=q[(i+1)%q.length];if(cross2(a,b,c)<=1e-8)continue;if(q.some((p,k)=>k!==i&&k!==(i+q.length-1)%q.length&&k!==(i+1)%q.length&&cross2(a,b,p)>=-1e-8&&cross2(b,c,p)>=-1e-8&&cross2(c,a,p)>=-1e-8))continue;result.push([a,b,c]);q.splice(i,1);found=true;break}if(!found)return []}if(q.length===3)result.push(q);return result;}
function clipPoly(poly,f,side){const inside=p=>side*(p[0]-f)>=-1e-8;let out=[];for(let i=0;i<poly.length;i++){const a=poly[i],b=poly[(i+1)%poly.length],A=inside(a),B=inside(b);if(A)out.push(a);if(A!==B){const t=(f-a[0])/(b[0]-a[0]);out.push([f,a[1]+t*(b[1]-a[1])])}}return simplify(out);}
function intervals(poly,axis,value){let hits=[];const other=1-axis;for(let i=0,j=poly.length-1;i<poly.length;j=i++){const a=poly[j],b=poly[i];if((a[axis]>value)!==(b[axis]>value))hits.push(a[other]+(b[other]-a[other])*(value-a[axis])/(b[axis]-a[axis]))}hits.sort((a,b)=>a-b);let r=[];for(let i=0;i+1<hits.length;i+=2)if(hits[i+1]-hits[i]>.001)r.push([hits[i],hits[i+1]]);return r;}
// Split a convex paper facet by a cutting half-plane. Return the part kept
// inside and the exterior pieces, so the cut never duplicates paper.
function cutClip(poly,region){let ins=poly,outs=[];const sign=Math.sign(region.reduce((s,p,i)=>s+p[0]*region[(i+1)%region.length][1]-p[1]*region[(i+1)%region.length][0],0))||1;
 for(let i=0;i<region.length&&ins.length>=3;i++){const A=region[i],B=region[(i+1)%region.length];if(len(sub(B,A))<1e-8)continue;let inside=[],outside=[];
  for(let j=0;j<ins.length;j++){const P=ins[j],Q=ins[(j+1)%ins.length],u=sign*cross2(A,B,P),v=sign*cross2(A,B,Q);if(u>=-1e-7)inside.push(P);if(u<=1e-7)outside.push(P);if(u*v< -1e-14){const t=u/(u-v),R=add(P,mul(sub(Q,P),t));inside.push(R);outside.push(R);}}
  const area=p=>Math.abs(p.reduce((sum,q,k)=>sum+q[0]*p[(k+1)%p.length][1]-q[1]*p[(k+1)%p.length][0],0))/2;inside=simplify(inside);outside=simplify(outside);if(outside.length>=3&&area(outside)>1e-6)outs.push(outside);ins=inside.length>=3&&area(inside)>1e-6?inside:[];
 }return {inside:ins,outside:outs};
}
function cutDevelopment(x,pr,panels){
 const {W,H,fold,poly}=pr,regions=[],nets=[],bad=[];const available=Math.min(fold,W-fold),accepted=[];
 for(const [sourceIndex,c] of normalizeCuts(x.cuts).entries()){const d=available*c.depth/100,span=H*c.span/100,v0=H*c.position/100-span/2,v1=v0+span,vm=(v0+v1)/2;let list=[],cuts=[],hinges=[],center=[];
  const P=(s,u,v)=>[fold+s*u,v],addRegion=(side,p,plane)=>list.push({side,p,plane}),both=(a,b)=>[P(-1,a,b),P(1,a,b)],plane=(d0,y0,d1,y1)=>d0>1e-7?[P(-1,d0,y0),P(1,d0,y0),P(-1,d1,y1)]:[P(-1,d1,y1),P(1,d1,y1),P(-1,d0,y0)];
  if(c.kind==='mouth'){
   cuts.push(both(d,vm));for(const y of [v0,v1]){const pl=plane(d,vm,0,y);for(const side of [-1,1]){addRegion(side,[P(side,0,vm),P(side,d,vm),P(side,0,y)],pl);hinges.push([P(side,d,vm),P(side,0,y)]);}center.push([P(1,0,vm),P(1,0,y)]);}
  }else if(c.kind==='curved'){
   const N=8,bend=(c.mirror?-1:1)*span*.26,shift=t=>bend*Math.sin(Math.PI*t),pl=plane(d,v0,d,v1);
   for(const side of [-1,1]){const low=[],high=[];for(let j=0;j<=N;j++){const t=j/N;low.push(P(side,d*t,v0+shift(t)));high.push(P(side,d*t,v1+shift(t)));}for(let j=0;j<N;j++){addRegion(side,[low[j],low[j+1],high[j+1],high[j]],pl);cuts.push([low[j],low[j+1]],[high[j],high[j+1]]);}hinges.push([P(side,d,v0),P(side,d,v1)]);}center.push([P(1,0,v0),P(1,0,v1)]);
  }else{
   let d0=c.kind==='single'?0:c.kind==='angled'?d*.48:d,d1=d;if(c.mirror)[d0,d1]=[d1,d0];const pl=plane(d0,v0,d1,v1);
   if(d0>0)cuts.push(both(d0,v0));if(d1>0)cuts.push(both(d1,v1));
   for(const side of [-1,1]){addRegion(side,simplify([P(side,0,v0),P(side,d0,v0),P(side,d1,v1),P(side,0,v1)]),pl);hinges.push([P(side,d0,v0),P(side,d1,v1)]);}center.push([P(1,0,v0),P(1,0,v1)]);if(c.kind==='nested'){const nd=d*.46,n0=vm-span*.19,n1=vm+span*.19,np=plane(nd,n0,nd,n1);cuts.push(both(nd,n0),both(nd,n1));for(const side of [-1,1]){list.push({side,p:[P(side,0,n0),P(side,nd,n0),P(side,nd,n1),P(side,0,n1)],plane:np,nested:true});hinges.push([P(side,nd,n0),P(side,nd,n1)]);}center.push([P(1,0,n0),P(1,0,n1)]);}
  }
  // Keep cuts away from the lower/top glue tabs and the outer contour. Reject
  // intersections with another cut; use arbitrary shapes when the region fits.
  const points=list.flatMap(r=>r.p),lo=Math.min(...points.map(p=>p[1])),hi=Math.max(...points.map(p=>p[1])),margin=Math.min(W,H)*.006;
  if(d<.05||lo<margin||hi>H-margin||accepted.some(r=>lo<r.hi+margin&&hi>r.lo-margin)||!list.every(r=>r.p.length>=3&&coveredPolygon(r.p,supportingRegions([poly])))){bad.push('cut');continue;}
  accepted.push({lo,hi});regions.push(...list.map(r=>({...r,cutId:nets.length,inverted:c.inverted})));nets.push({kind:c.kind,cuts,hinges,center,sourceIndex});
 }
 let facets=panels;for(const r of regions){const next=[];for(const f of facets){if(f.side!==r.side||(r.nested?f.cutId!==r.cutId||!f.cut:!!f.cut)){next.push(f);continue;}const result=cutClip(f.p,r.p);next.push(...result.outside.map(p=>({...f,p})));if(result.inside.length>=3)next.push({...f,p:result.inside,cut:[...(f.cut||[]),...(r.inverted?[r.plane]:[])],cutId:r.cutId});}facets=next;}
 return {panels:facets,nets,bad};
}
// The inner bevel reaches the spine at a setback of depth*cot(beta/2).
// Leave material between the two bevels even on a short, acute glue hinge.
function vTabBevel(span, requestedDepth, includedAngle){
 const innerRatio=Math.max(1,1/Math.tan(includedAngle*Math.PI/360));
 const depth=Math.min(requestedDepth,span*.9/(1+innerRatio));
 return {depth,inner:depth*innerRatio};
}

// IDs are local to an insert. The same IDs travel with the physical surfaces
// across the flat development, the posed render facets and the glue receivers.
function rectangularVTopology(pr,tabs){
 const ridgeStart=[pr.fold,pr.offset],ridgeEnd=[pr.fold,pr.H];
 const panels=[],hinges=[{id:'ridge',panels:['wing-L','wing-R'],axis:[ridgeStart,ridgeEnd]}];
 for(const tab of tabs){
  const left=tab.side<0,wingId=left?'wing-L':'wing-R',tabId=left?'tab-A':'tab-B';
  const [a,b]=tab.p,outer=Math.abs(a[0]-pr.fold)>Math.abs(b[0]-pr.fold)?a:b;
  const axis=[ridgeStart,outer];
  const wing=[ridgeStart,outer,[outer[0],pr.H],ridgeEnd];
  panels.push({id:wingId,role:'wing',side:tab.side,outline:left?wing.reverse():wing});
  // Preserve the legacy rendering/port order on tab.p; the exchange polygons
  // share a counterclockwise net winding so incidence and face normals agree.
  const tabOutline=cross2(...tab.p.slice(0,3))<0?tab.p.slice().reverse():tab.p;
  panels.push({id:tabId,role:'glue-tab',side:tab.side,outline:tabOutline});
  tab.panelId=tabId;
  hinges.push({id:left?'hinge-A':'hinge-B',panels:[wingId,tabId],axis});
 }
 return {version:1,units:'mm',panels,hinges};
}
// A triangle, a polygonal half ellipse and a parallel insert are each composed
// of two convex wings. Clip the actual die line so no triangulation diagonals
// become physical edges in the FOLD file or the contact model.
function contourTopology(profile,tabs,ridge){
 const panels=[],hinges=[{id:'ridge',panels:['wing-L','wing-R'],axis:ridge.map(v=>[profile.fold,v])}];
 for(const tab of tabs){
  const left=tab.side<0,wingId=left?'wing-L':'wing-R';
  tab.panelId=left?'tab-A':'tab-B';
  const wing=clipPoly(profile.poly,profile.fold,tab.side);
  panels.push({id:wingId,role:'wing',side:tab.side,outline:wing});
  const outline=cross2(...tab.p.slice(0,3))<0?tab.p.slice().reverse():tab.p;
  panels.push({id:tab.panelId,role:'glue-tab',side:tab.side,outline});
  hinges.push({id:left?'hinge-A':'hinge-B',panels:[wingId,tab.panelId],axis:tab.p.slice(0,2)});
 }
 return {version:1,units:'mm',panels,hinges};
}
const cache=new Map();
function development(x){const k=JSON.stringify([x.type,x.params,x.outline,x.vAngle??90,x.cuts||[],x.bonded,x.topBond,x.port,x.creases]);if(cache.has(k))return cache.get(k);const pr=profile(x),{poly,fold,W,H}=pr;
 const tris=triangles(poly),panels=[];for(const t of tris)for(const side of [-1,1]){const p=clipPoly(t,fold,side);if(p.length>=3&&Math.abs(cross2(p[0],p[1],p[2]))>1e-8)panels.push({side,p})}
 const tabs=[];if(isParallel(x)){const t=Math.min(x.params.glueDepth||8,anchorDistance(x)),m=Math.min(t,H/4);tabs.push({side:-1,p:[[0,0],[0,H],[-t,H-m],[-t,m]]},{side:1,p:[[W,0],[W,H],[W+t,H-m],[W+t,m]]});}
 if(Math.abs(pr.lean)>1e-7&&x.bonded){
  const span=W/2/Math.cos(pr.lean);
  const {depth,inner}=vTabBevel(span,Math.min(x.params.glueDepth,span*.2),x.vAngle??90);
  for(const side of [-1,1]){
   const along=[side*Math.cos(pr.lean),Math.sin(pr.lean)],out=[side*Math.sin(pr.lean),-Math.cos(pr.lean)];
   const point=(u,v)=>[fold+along[0]*u+out[0]*v,pr.offset+along[1]*u+out[1]*v];
   tabs.push({side,p:[point(0,0),point(span,0),point(span-depth,depth),point(inner,depth)]});
  }
 }
 const needsTabs=Math.abs(pr.lean)<1e-7&&x.type!=='atlas'&&x.type!=='sheet'&&(!isForm(x)||x.bonded&&pTilt(x)<.01);
 const fullBottom=isForm(x)||x.type==='triangle'||x.type==='ellipse';
 if(needsTabs)for(const [a,b] of (fullBottom?[[0,W]]:intervals(poly,1,Math.min(.005,H/1000)))){
  for(const side of [-1,1]){
   const l=Math.max(a,side<0?0:fold),r=Math.min(b,side<0?fold:W);
   if(r-l<.5)continue;
   const {depth,inner}=vTabBevel(r-l,isForm(x)?x.params.glueDepth:8,x.vAngle??90);
   tabs.push({side,p:[[l,0],[r,0],[r-(side<0?inner:depth),-depth],[l+(side<0?depth:inner),-depth]]});
  }
 }
 const rectangularV=(x.type==='v'||isForm(x)&&x.bonded&&pTilt(x)===0&&x.params.morph===0)
  &&!x.topBond&&!x.cuts?.length&&!x.creases?.length;
 const convexInsert=(x.type==='triangle'||x.type==='ellipse'||isParallel(x)&&x.bonded)
  &&!x.topBond&&!x.cuts?.length&&!x.creases?.length;
 const folds=intervals(poly,0,rectangularV||convexInsert?fold:fold+1e-6),ridge=folds.slice().sort((a,b)=>(b[1]-b[0])-(a[1]-a[0]))[0];
 const problems=[];if(pr.problem)problems.push(pr.problem);if(needsTabs&&(!tabs.some(t=>t.side===-1)||!tabs.some(t=>t.side===1)))problems.push('tabs');if(!ridge||ridge[1]-ridge[0]<2-1e-7||!tris.length)problems.push('fold');if(needsTabs&&!intervals(poly,1,.005).length)problems.push('tabs');
 const topTabs=[];if(x.type==='upper'||formTop(x)&&x.topBond){const depth=x.params.glueDepth??8;for(const side of [-1,1]){const l=side<0?0:fold,r=side<0?fold:W,cot=1/Math.tan((x.vAngle??90)*Math.PI/360),m=Math.min(depth,(r-l)*.9/(1+Math.max(1,cot))),inner=m*Math.max(1,cot);topTabs.push({side,p:[[l,H],[r,H],[r-(side<0?inner:m),H+m],[l+(side<0?m:inner),H+m]]})}}
 const cut=cutDevelopment(x,pr,panels);problems.push(...cut.bad);const extraCreases=(x.creases||[]).flatMap(c=>intervals(poly,1,H*c/100).map(([u,v])=>[[u,H*c/100],[v,H*c/100]]));const r={...pr,panels:cut.panels,tabs,topTabs,folds,ridge,problems,cutNets:cut.nets,extraCreases};
 if((rectangularV||convexInsert)&&tabs.length===2&&!problems.length){
  r.topology=rectangularV?rectangularVTopology(pr,tabs):contourTopology(pr,tabs,ridge);
  for(const panel of r.panels)panel.panelId=panel.side<0?'wing-L':'wing-R';
 }
 if(cache.size>100)cache.clear();cache.set(k,r);return r;}
// A connection is an actual paper crease or a line through a glue flap.
 // Coordinates of each port also map a child's mounting footprint back to the parent net.
function portSpecs(x){
 if(x.type==='atlas')return [];const d=development(x),out=[];
 if(d.ridge)out.push({id:'ridge',kind:'ridge'});if(isParallel(x)||Math.abs(d.lean)>1e-7)return out;
 if(d.topTabs.length===2||formTop(x))out.push({id:'upper-center',kind:'upper-center'});
 d.tabs.forEach((t,i)=>{out.push({id:'base-'+i,kind:'base',tab:t});out.push({id:'baseglue-'+i,kind:'baseglue',tab:t})});
 d.topTabs.forEach((t,i)=>{
   out.push({id:'top-'+i,kind:'top',tab:t});
   out.push({id:'glue-'+i,kind:'glue',tab:t});
 });
 return out;
}
function frameAt(beta,a){const s=Math.sin(a),c=Math.cos(a),b=beta*Math.PI/360,t=Math.sin(b),d=Math.cos(b);
 const R=unit([0,-t*c,d]),L=[-t*s,d,t*c],Q=[t*s,d,t*c];
 return {R,L,Q};}
const manualSheet=x=>x?.type==='atlas'&&x.atlas?.lesson===90;
const hasManualSheet=project=>project.items.some(manualSheet);
const atlasMeshCache=new Map();
function atlasMesh(n,v,angle){const c=root.MotionLabAtlas?.model(n,v);if(!c||!root.CourseStudioMesh)return null;const a=clamp(Math.round(angle),0,180),key=n+':'+v+':'+a;if(atlasMeshCache.has(key))return atlasMeshCache.get(key);let f;try{f=root.CourseStudioMesh(c,a/180);}catch(e){return null;}if(!f?.length)return null;if(atlasMeshCache.size>=50)atlasMeshCache.delete(atlasMeshCache.keys().next().value);atlasMeshCache.set(key,f);return f;}
function atlasInfo(n,v){if(n===90&&v===0&&root.CourseTransformation90)return {lesson:n,variant:v,w:297,h:210,cx:0,cy:0,flat:true};const c=root.MotionLabAtlas?.model(n,v);if(!c)return null;const meshes=[0,45,90,135,180].map(a=>atlasMesh(n,v,a));if(meshes.some(f=>!f))return null;const points=meshes.flatMap(f=>f.flatMap(q=>q.p)),xs=points.map(p=>p[0]),ys=points.map(p=>p[1]),zs=points.map(p=>p[2]),lo=Math.min(...xs),hi=Math.max(...xs),bottom=Math.min(...ys),top=Math.max(...ys),flat=!!c.flat;return {lesson:n,variant:v,w:Math.max(5,flat?hi-lo:Math.max(Math.abs(lo),Math.abs(hi),Math.abs(Math.min(...zs)),Math.abs(Math.max(...zs)))*2),h:Math.max(5,top-bottom),cx:flat?lo:0,cy:(bottom+top)/2,flat};}
function atlasInstance(x,angle){
 if(manualSheet(x)&&root.CourseTransformation90){
  const m=root.CourseTransformation90.bookPlan(angle/180),faces=m.faces.map(q=>({...q,p:q.p.map(p=>p.slice())}));
  for(const p of m.glues)faces.push({p,c:'#d8ff36',role:'atlas-glue',overlayOnly:true,glueGroup:{}});
  return {id:x.id,faces,mounts:[],ports:[],frame:null,angle,dev:development(x),atlas:true,manualSheet:true,paperPoint:(u,v)=>[u-148.5,v-105,0]};
 }
 let d=development(x);const m=x.atlas,f=atlasMesh(m.lesson,m.variant,angle),k=x.params.width/m.w,a=angle*Math.PI/360,rev=x.reverse?-1:1;
 const transform=([u,v,z])=>{const y=(v-m.cy)*k*rev+x.y;if(m.flat){const q=(u-m.cx)*k+1.5;return [rev*(q*Math.sin(a)-z*k*Math.cos(a)),y,q*Math.cos(a)+z*k*Math.sin(a)];}return [u*k*rev,y,z*k];};
 const faces=(f||[]).map(q=>({...q,p:q.p.map(transform)}));if(!faces.length)d={...d,problems:['atlas']};
 return {id:x.id,faces,mounts:[],ports:[],frame:null,angle,dev:d,atlas:true,paperPoint:(u,v,side)=>[rev*(u-d.W/2)*Math.sin(a),rev*(v-d.H/2)+x.y,Math.abs(u-d.W/2)*Math.cos(a)]};
}
function instance(x,angle,frame=null){if(x.type==='atlas')return atlasInstance(x,angle);const dev=development(x),a=clamp(angle,0,180)*Math.PI/360,{R,L,Q}=frameAt(x.vAngle??90,a),k=x.reverse?-1:1,beta=(x.vAngle??90)*Math.PI/360,si=Math.sin(beta),co=Math.cos(beta);
 const section=isParallel(x)?parallelSection(x,angle):null,lean=dev.lean||0,mean=mul(add(L,Q),.5),ml=len(mean),tLean=Math.sin(lean)/ml,LR=unit(add(mul(mean,tLean/ml),mul(R,Math.sqrt(Math.max(0,1-tLean*tLean))))),LC=Math.cos(lean);
 const leanUV=(q,side)=>{const d=side*(q[0]-dev.fold),v=q[1]-dev.offset;return [d*LC+v*Math.sin(lean),d*Math.sin(lean)-v*LC];};
 const tilt=isForm(x)?pTilt(x)*Math.PI/180:0;
 const formY=unit(add(mul(R,Math.cos(tilt)),[0,Math.sin(tilt),0]));
 const local=([u,v],side,tab=false)=>{const d=Math.abs(u-dev.fold),g=side<0?L:Q;
  if(section){const {D,B,horizontal,base,lift}=section;if(tab){const r=D-Math.max(0,d-B);return [side*r*Math.sin(a),v-dev.H/2,r*Math.cos(a)];}const f=d/B;return [side*f*horizontal,v-dev.H/2,base+(1-f)*lift];}
  if(Math.abs(lean)>1e-7){if(tab){const [s,t]=leanUV([u,v],side),r=s*si-t*co,y=s*co+t*si;return [side*r*Math.sin(a),y,r*Math.cos(a)];}const U=mul(sub(g,mul(LR,Math.sin(lean))),1/LC);return add(mul(U,d),mul(LR,v-dev.offset));}
  if(isForm(x)&&tilt>1e-7&&!tab){const across=add(mul(g,Math.cos(tilt)),mul([side*Math.sin(a),0,Math.cos(a)],Math.sin(tilt))),axis=unit(sub(across,mul(formY,dot(across,formY))));return add(mul(axis,d),mul(formY,v-dev.H/2*Math.sin(tilt)));}
  if(x.type==='sheet')return [side*d*Math.sin(a),v-dev.H/2,d*Math.cos(a)];
  if(tab==='top')return add(mul(R,dev.H),local([u,dev.H-v],side,true));
  if(tab){const b=-v,r=d*si-b*co,y=d*co+b*si;return [side*r*Math.sin(a),y,r*Math.cos(a)]}
  return add(mul(g,d),mul(R,v));};
 const world=p=>{const q=[p[0]*k,p[1]*k+x.y,p[2]];return frame?add(frame.M,add(mul(frame.X,q[0]),add(mul(frame.Y,q[1]),mul(frame.Z,q[2])))):q};
 const localPaper=q=>local(q,q[0]<dev.fold?-1:1),cross=(u,v)=>[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
 const reversePoint=(q,side,planes)=>{let p=local(q,side);for(const plane of [...(planes||[])].reverse()){const [A,B,C]=plane.map(localPaper),n=unit(cross([1,0,0],sub(C,A)));p=sub(p,mul(n,2*dot(sub(p,A),n)));}return p;};
 const tex=root.PaperStudioTextures?.get(x.image);const faces=dev.panels.map(({p,side,cut,cutId,panelId})=>({...(panelId?{partId:x.id,panelId}:{}),p:p.map(q=>world(reversePoint(q,side,cut))),c:cut?'#f0b3c7':'#ffffff',...(cut?{role:'reverse-cut',cutIndex:dev.cutNets[cutId]?.sourceIndex}:{}),...(tex?{texture:tex,textureBoth:true,uv:p.map(([u,v])=>[u/dev.W,1-v/dev.H])}:{})}));
 const mounts=dev.tabs.map(({p,side})=>p.map(q=>{const d=Math.abs(q[0]-dev.fold),b=-q[1];if(section)return [k*side*(section.D-Math.max(0,d-section.B)),k*(q[1]-dev.H/2)+x.y];if(Math.abs(lean)>1e-7){const [s,t]=leanUV(q,side);return [k*side*(s*si-t*co),k*(s*co+t*si)+x.y];}return [k*side*(d*si-b*co),k*(d*co+b*si)+x.y]}));
 dev.topTabs.forEach(({p,side},tabIndex)=>faces.push({p:p.map(q=>world(local(q,side,'top'))),c:'#d8ff36',priority:.02,role:'upper-glue',tabIndex}));
 dev.tabs.forEach(({p,side,panelId},tabIndex)=>faces.push({...(panelId?{partId:x.id,panelId}:{}),p:p.map(q=>world(local(q,side,true))),c:'#d8ff36',priority:.02,role:'lower-glue',tabIndex}));
 const ports=[];if(dev.ridge){const [lo,hi]=dev.ridge,A=world(mul(R,lo)),B=world(mul(R,hi)),Y=unit(sub(B,A)),M=mul(add(A,B),.5),left=unit(sub(world(add(mul(R,(lo+hi)/2),L)),M)),right=unit(sub(world(add(mul(R,(lo+hi)/2),Q)),M)),theta=Math.acos(clamp(dot(left,right),-1,1));
  // Symmetry fixes X even at exact closure, where Q-L vanishes. Use the
  // bisector at the actual angle to keep child transforms rigid at endpoints.
  const X=[1,0,0],Z=unit(add(L,Q)),rotate=q=>frame?add(mul(frame.X,k*q[0]),add(mul(frame.Y,k*q[1]),mul(frame.Z,q[2]))):[k*q[0],k*q[1],q[2]];
  const common={Y,X:rotate(X),Z:rotate(Z),angle:theta*180/Math.PI};
  ports.push({id:'ridge',kind:'ridge',A,B,M,...common,length:hi-lo,ridgeMid:(lo+hi)/2});
  if(isForm(x)&&tilt>1e-7&&!isFlat(x)){const A=world(local([dev.fold,lo],1)),B=world(local([dev.fold,hi],1)),M=mul(add(A,B),.5),Y=unit(sub(B,A));const left=unit(sub(world(local([0,(lo+hi)/2],-1)),M)),right=unit(sub(world(local([dev.W,(lo+hi)/2],1)),M));const X=unit(sub(right,left)),Z=unit(add(left,right));ports[0]={id:'ridge',kind:'ridge',A,B,M,Y,X:len(X)>.5?X:rotate([1,0,0]),Z:len(Z)>.5?Z:rotate([0,0,1]),angle:Math.acos(clamp(dot(left,right),-1,1))*180/Math.PI,length:hi-lo,ridgeMid:(lo+hi)/2};}
  if(Math.abs(lean)>1e-7){const A=world(local([dev.fold,lo],1)),B=world(local([dev.fold,hi],1)),M=mul(add(A,B),.5),Y=unit(sub(B,A)),UL=mul(sub(L,mul(LR,Math.sin(lean))),1/LC),UR=mul(sub(Q,mul(LR,Math.sin(lean))),1/LC),xx=unit(sub(UR,UL)),zz=unit(add(UL,UR));ports[0]={id:'ridge',kind:'ridge',A,B,M,Y,X:rotate(len(xx)>.5?xx:[1,0,0]),Z:rotate(len(zz)>.5?zz:[0,0,1]),angle:Math.acos(clamp(dot(UL,UR),-1,1))*180/Math.PI,length:hi-lo,ridgeMid:(lo+hi)/2};}
  if(isParallel(x)){const A=world(local([dev.fold,lo],1)),B=world(local([dev.fold,hi],1)),M=mul(add(A,B),.5);ports[0]={id:'ridge',kind:'ridge',A,B,M,Y:rotate([0,1,0]),X:rotate([1,0,0]),Z:rotate([0,0,-1]),angle:section.angle,length:hi-lo,ridgeMid:(lo+hi)/2};}
  if(isFlat(x)){
   const M=world([0,0,0]),Y=rotate([0,1,0]),X=rotate([1,0,0]),Z=rotate([0,0,1]);
   ports[0]={id:'ridge',kind:'ridge',M,A:world([0,-dev.H/2,0]),B:world([0,dev.H/2,0]),X,Y,Z,angle:angle,length:dev.H,ridgeMid:dev.H/2};
  }
  if(dev.topTabs.length===2||formTop(x)){
   const M=world(mul(R,dev.H)),Y=rotate([0,1,0]),X=rotate([1,0,0]),Z=rotate([0,0,1]);
   const length=Math.max(2,Math.min(x.params.glueDepth??8,dev.W*.225));
   ports.push({id:'upper-center',kind:'upper-center',A:sub(M,mul(Y,length/2)),B:add(M,mul(Y,length/2)),M,Y,X,Z,angle,length,ridgeMid:dev.H,pairedUpper:true});
  }
 }
 if(ports[0]?.id==='ridge'){
  const gain=ridgeGain(x);
  if(gain!==null)ports[0].angle=2*Math.asin(Math.min(1,gain*Math.sin(a)))*180/Math.PI;
 }
 // For each tab, build a hinge from its actual two adjoining paper planes.
 // The limiting pose keeps the frame continuous when a fold is flat or fully shut.
 for(const spec of portSpecs(x).filter(p=>p.tab)){
  const {tab:t,kind,id}=spec, [a0,b0,c0,d0]=t.p, isBase=kind==='base'||kind==='baseglue';
  const glue=kind==='glue'||kind==='baseglue',v=glue?(a0[1]+c0[1])/2:a0[1];
  const u0=glue?(a0[0]+d0[0])/2:a0[0],u1=glue?(b0[0]+c0[0])/2:b0[0],mid=(u0+u1)/2;
  const A=world(local([u0,v],t.side,isBase?true:kind==='glue'?'top':false)),B=world(local([u1,v],t.side,isBase?true:kind==='glue'?'top':false)),M=mul(add(A,B),.5),Y=unit(sub(B,A));
  const toward=(sign,tab)=>unit(sub(world(local([mid,v+sign],t.side,tab)),M));
  const left=toward(isBase?1:-1,kind==='baseglue'?true:kind==='glue'?'top':false),right=toward(isBase?-1:1,isBase?true:'top');
  const theta=Math.acos(clamp(dot(left,right),-1,1));
  const X=unit(sub(right,left)),sum=add(left,right);let Z=unit(sum);
  // At a flat seam the two directions are opposite; use a stable surface normal.
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  if(len(sum)<1e-7){
   if(kind==='base'){Z=unit(sub(world([-t.side,0,0]),world([0,0,0])));}
   else Z=unit(cross(X,Y));
  }
  // The base crease is never zero-angle in its valid range but guard degenerate poses.
  const XX=len(X)>.5?X:unit(cross(Y,Z));
  ports.push({id,kind,A,B,M,Y,X:XX,Z,angle:theta*180/Math.PI,length:len(sub(B,A)),net:{mid,v,sign:isBase?-1:1,tab:t.p,glue}});
 }
 // A root insert is mounted directly on the base. A child uses its parent
 // port's local frame, so a base-page receiver ID would be wrong there.
 const bonds=dev.topology&&!x.parent?dev.tabs.map((tab,i)=>({
  panelId:tab.panelId,receiverId:k*tab.side<0?'base-left':'base-right',receiverOutline:mounts[i]
 })):null;
 const physicalPanels=()=>dev.topology.panels.map(({id,side,role,outline})=>({
  id,points:outline.map(q=>world(local(q,side,role==='glue-tab')))
 }));
 return {id:x.id,faces,mounts,...(dev.topology?{physicalPanels}:{}),...(bonds?{bonds}:{}),ports,frame,angle,dev,section,infeasible:!!section?.infeasible,paperPoint:(u,v,side)=>world(local([u,v],side))};}
function parents(x){return [...new Set([x?.parent,...(x?.supports||[])].filter(Boolean))];}
function canAttach(p,child,parent){const pending=[parent],seen=new Set();while(pending.length){const id=pending.pop();if(!id||seen.has(id))continue;if(id===child)return false;seen.add(id);pending.push(...parents(p.items.find(x=>x.id===id)));}return true;}
function syncFormBonds(project){for(const x of project.items){if(isForm(x)){x.topBond=formTop(x)&&project.items.some(q=>q.port==='upper-center'&&parents(q).includes(x.id));}}return project;}
function solve(project,angle,options={}){syncFormBonds(project);const done=new Map(),errors=[],manual=hasManualSheet(project)&&!options.assessment;
 function go(x,seen=new Set()){if(!x?.id)return null;if(done.has(x.id))return done.get(x.id);if(seen.has(x.id))return null;seen=new Set([...seen,x.id]);
  const carrier=x.parent?go(project.items.find(i=>i.id===x.parent),seen):null;let frame=x.parent?carrier?.ports.find(p=>p.id===(x.port||'ridge')):null;
  if(x.parent&&!frame){errors.push(x.id);return null}
  let joints=[];
  if(isFlat(x)&&x.port==='upper-center'&&frame){
   const ids=parents(x);joints=ids.map(id=>{const g=go(project.items.find(i=>i.id===id),seen);return {id,g,port:g?.ports.find(p=>p.id==='upper-center')}});
   if(joints.some(j=>!j.port)){errors.push(x.id);return null}
   const offsets=joints.map(j=>dot(sub(j.port.M,frame.M),frame.Y));const mid=(Math.min(...offsets)+Math.max(...offsets))/2;
   frame={...frame,M:add(frame.M,mul(frame.Y,mid)),length:Math.max(frame.length,Math.max(...offsets)-Math.min(...offsets)+frame.length)};
   frame.A=sub(frame.M,mul(frame.Y,frame.length/2));frame.B=add(frame.M,mul(frame.Y,frame.length/2));
  }
  const g=instance(x,frame?frame.angle:manual&&!manualSheet(x)?root.CourseTransformation90.timeline(angle/180).opening*180:angle,frame);
  if(isFlat(x)&&carrier&&/^(baseglue|glue)-/.test(x.port)){
   const [kind,index]=x.port.split('-');g.surfaceJoint=carrier.faces.filter(q=>q.role===(kind==='glue'?'upper-glue':'lower-glue')&&q.tabIndex===+index);
  }
  if(joints.length){g.joints=joints;const tol=.03;g.jointMismatch=joints.some(j=>{const d=sub(j.port.M,frame.M),along=dot(d,frame.Y);return len(sub(d,mul(frame.Y,along)))>tol||Math.abs(j.port.angle-frame.angle)>.03||dot(j.port.X,frame.X)<.9999||dot(j.port.Y,frame.Y)<.9999||dot(j.port.Z,frame.Z)<.9999;});}
  done.set(x.id,g);return g;
 }for(const x of project.items)go(x);return {groups:project.items.map(x=>done.get(x.id)).filter(Boolean),errors,manual};}
function contains(poly,x,y){let hit=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){const a=poly[j],b=poly[i];if(Math.abs(cross2(a,b,[x,y]))<.001&&x>=Math.min(a[0],b[0])-.001&&x<=Math.max(a[0],b[0])+.001&&y>=Math.min(a[1],b[1])-.001&&y<=Math.max(a[1],b[1])+.001)return true;if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])hit=!hit}return hit;}
// Supporting paper is a union of finite polygons, not its bounding rectangle.
const box2=poly=>[Math.min(...poly.map(p=>p[0])),Math.min(...poly.map(p=>p[1])),Math.max(...poly.map(p=>p[0])),Math.max(...poly.map(p=>p[1]))];
const area2=poly=>Math.abs(poly.reduce((s,p,i)=>s+p[0]*poly[(i+1)%poly.length][1]-p[1]*poly[(i+1)%poly.length][0],0))/2;
const overlaps=(a,b)=>a[0]<=b[2]+.001&&a[2]>=b[0]-.001&&a[1]<=b[3]+.001&&a[3]>=b[1]-.001;
function supportingRegions(polys){return polys.filter(p=>p.length>=3&&area2(p)>1e-7).map(poly=>({poly,box:box2(poly)}));}
function coveredPolygon(subject,regions){
 const bounds=box2(subject),near=regions.filter(r=>overlaps(bounds,r.box));
 const covered=p=>near.some(r=>p[0]>=r.box[0]-.001&&p[0]<=r.box[2]+.001&&p[1]>=r.box[1]-.001&&p[1]<=r.box[3]+.001&&contains(r.poly,...p));
 if(subject.some(p=>!covered(p)))return false;
 const center=mul(subject.reduce((sum,p)=>add(sum,p),[0,0]),1/subject.length);
 if(!covered(center))return false;
 // Test every sub-segment split by the actual paper boundaries; catches cutouts between vertices.
 const cross=(a,b)=>a[0]*b[1]-a[1]*b[0];
 for(let i=0;i<subject.length;i++){
  const a=subject[i],b=subject[(i+1)%subject.length],v=sub(b,a),ts=[0,1];
  for(const r of near)for(let k=0;k<r.poly.length;k++){
   const q=r.poly[k],w=sub(r.poly[(k+1)%r.poly.length],q),den=cross(v,w);if(Math.abs(den)<1e-9)continue;
   const t=cross(sub(q,a),w)/den,u=cross(sub(q,a),v)/den;if(t>0&&t<1&&u>=0&&u<=1)ts.push(t);
  }
  ts.sort((a,b)=>a-b);for(let j=1;j<ts.length;j++)if(!covered(add(a,mul(v,(ts[j-1]+ts[j])/2))))return false;
 }
 // An enclosed cutout may not cross the child's outline. Probe either side of nearby paper edges.
 for(const r of near)for(let k=0;k<r.poly.length;k++){
  const a=r.poly[k],b=r.poly[(k+1)%r.poly.length],v=sub(b,a),n=mul(unit([-v[1],v[0]]),.01),m=mul(add(a,b),.5);
  for(const p of [add(m,n),sub(m,n)])if(contains(subject,...p)&&!covered(p))return false;
 }
 return true;
}
// Both card panels bound the interior wedge. Signed distances are linear on planar faces,
// so checking all their vertices detects any part that enters the back of the card.
function paperCrossings(scene,angle){
 const a=clamp(scene.manual?180:angle,0,180)*Math.PI/360,s=Math.sin(a),c=Math.cos(a);
 return scene.groups.filter(g=>!g.atlas&&(g.infeasible||g.faces.some(f=>f.p.some(([x,y,z])=>z*s-Math.abs(x)*c<-.02)))).map(g=>g.id);
}
// Pose-only thickness diagnostic for the convex physical panels of the
// supported inserts. The unchanged kinematics describe a mid-surface;
// overlap at a hinge therefore diagnoses this thickness model and is reported.
const cross3=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
function panelPrism(points, thickness){
 const edges=points.map((p,i)=>unit(sub(points[(i+1)%points.length],p)));
 const normal=unit(cross3(edges[0],edges[1])),offset=mul(normal,thickness/2);
 const vertices=points.flatMap(p=>[add(p,offset),sub(p,offset)]);
 const directions=[...edges,normal],normals=[normal,...edges.map(e=>unit(cross3(e,normal)))];
 const bounds=[0,1,2].map(i=>{
  const coords=vertices.map(p=>p[i]);
  return [Math.min(...coords),Math.max(...coords)];
 });
 return {vertices,directions,normals,bounds};
}
function prismContact(a,b,tolerance){
 if(a.bounds.some(([lo,hi],i)=>hi<b.bounds[i][0]-tolerance||lo>b.bounds[i][1]+tolerance))return null;
 let gap=-Infinity,witnessAxis=null;
 function test(axis){
  const length=len(axis);
  // Parallel edges do not define a separating axis.
  if(length<1e-10)return true;
  const n=mul(axis,1/length);
  const u=a.vertices.map(v=>dot(v,n)),v=b.vertices.map(p=>dot(p,n));
  const upperGap=Math.min(...v)-Math.max(...u),lowerGap=Math.min(...u)-Math.max(...v);
  const separation=Math.max(upperGap,lowerGap);
  if(separation>tolerance)return false;
  if(separation>gap){gap=separation;witnessAxis=upperGap>=lowerGap?n:mul(n,-1);}
  return true;
 }
 for(const axis of [...a.normals,...b.normals])if(!test(axis))return null;
 for(const u of a.directions)for(const v of b.directions)if(!test(cross3(u,v)))return null;
 return {type:gap < -tolerance?'overlap':'touching',projectedGapMm:gap,witnessAxis};
}
// Contract the two fixed tab bonds onto their receiving page bodies. For a
// two-wing insert, its ridge is the independent chord of the spanning tree
// formed by the shared spine and the two outer hinges. The orientation below
// is from the left page through the insert and back along the spine.
function rootInsertGraph(project,scene,angle){
 const spine='card/spine',left='card/base-left',right='card/base-right';
 const h=sizes[project.size][1]/2,rad=angle*Math.PI/360;
 const nodes=[left,right],hinges=[{id:spine,from:left,to:right,axis:[[0,-h,0],[0,h,0]]}];
 const cycles=[],bonds=[];
 for(const group of scene.groups){
  if(group.frame||group.infeasible||!group.bonds||!group.physicalPanels)continue;
  const qualify=id=>'insert/'+group.id+'/'+id;
  const tabOn=side=>group.bonds.find(b=>b.receiverId===side).panelId;
  const tabLeft=tabOn('base-left'),tabRight=tabOn('base-right');
  const pageForTab=id=>id===tabLeft?left:right;
  const wingForTab=id=>group.dev.topology.hinges.find(x=>x.panels.includes(id)).panels.find(p=>p!==id);
  const wingLeft=wingForTab(tabLeft),wingRight=wingForTab(tabRight);
  const faces=group.physicalPanels();
  const byId=new Map(faces.map(p=>[p.id,p.points]));
  const localHinges=new Map();
  for(const joint of group.dev.topology.hinges){
   const [first,second]=joint.panels;
   const panel=group.dev.topology.panels.find(p=>p.id===first);
   const axis=joint.axis.map(endpoint=>{
    const i=panel.outline.findIndex(v=>len(sub(endpoint,v))<1e-7);
    return byId.get(first)[i];
   });
   const h={id:qualify(joint.id),from:qualify(first),
    to:second===tabLeft||second===tabRight?pageForTab(second):qualify(second),axis};
   hinges.push(h);localHinges.set(second===tabLeft||second===tabRight?second:'ridge',h);
  }
  const move=(key,from)=>{const e=localHinges.get(key);return {hinge:e.id,direction:e.from===from?1:-1}};
  nodes.push(qualify(wingLeft),qualify(wingRight));
  cycles.push({partId:group.id,traversal:[move(tabLeft,left),move('ridge',qualify(wingLeft)),
   move(tabRight,qualify(wingRight)),{hinge:spine,direction:-1}]});
  for(const bond of group.bonds){
   const tab=group.faces.find(p=>p.panelId===bond.panelId&&p.role==='lower-glue');
   const expected=bond.receiverOutline.map(([x,y])=>[x*Math.sin(rad),y,Math.abs(x)*Math.cos(rad)]);
   bonds.push({panel:qualify(bond.panelId),body:pageForTab(bond.panelId),
    maxVertexResidualMm:Math.max(...tab.p.map((p,i)=>len(sub(p,expected[i]))))});
  }
 }
 return {units:'mm',nodes,hinges,bonds,cycles,cycleRank:hinges.length-nodes.length+1};
}
function vFoldContacts(project,angle){
 const thickness=project.paperThickness,tolerance=1e-7;
 if(!Number.isFinite(angle)||angle<0||angle>180)throw RangeError('Expected a page angle from 0 to 180 degrees');
 if(!Number.isFinite(thickness)||thickness<=0)throw RangeError('Expected positive paper thickness in mm');
 const scene=hasManualSheet(project)?{groups:[],errors:project.items.map(x=>x.id)}:solve(project,angle);
 const panels=[],skipped=new Set(scene.errors),contacts=[];
 for(const g of scene.groups){
  if(g.frame||g.infeasible||!g.physicalPanels){skipped.add(g.id);continue;}
  for(const panel of g.physicalPanels())panels.push({partId:g.id,panelId:panel.id,
   hinges:g.dev.topology.hinges,prism:panelPrism(panel.points,thickness)});
 }
 for(let i=0;i<panels.length;i++)for(let j=i+1;j<panels.length;j++){
  const a=panels[i],b=panels[j],contact=prismContact(a.prism,b.prism,tolerance);
  if(!contact)continue;
  const hinge=a.partId===b.partId?a.hinges.find(h=>h.panels.includes(a.panelId)&&h.panels.includes(b.panelId)):null;
  contacts.push({a:{partId:a.partId,panelId:a.panelId},b:{partId:b.partId,panelId:b.panelId},hingeId:hinge?.id??null,...contact});
 }
 return {angleDeg:angle,thicknessMm:thickness,thicknessSource:project.paperAuto?'basis-weight-estimate':'project-setting',
  model:'symmetric-panel-prisms',scope:'root-convex-two-wing-inserts',baseIncluded:false,
  toleranceMm:tolerance,panelCount:panels.length,skippedPartIds:[...skipped],contacts,
  attachmentGraph:rootInsertGraph(project,scene,angle)};
}
function parentOverhang(x,g,parent){
 if(!g.frame||!parent)return true;
 const regions=supportingRegions(parent.faces.map(f=>f.p.map(p=>[p[1],p[2]])));
 return g.faces.some(f=>!coveredPolygon(f.p.map(p=>[p[1],p[2]]),regions));
}
function sheetContact(g,x){
 if(!g.joints?.length&&!g.surfaceJoint?.length)return true;if(g.jointMismatch)return false;
 const f=g.frame,origin=add(f.M,mul(f.Y,x.y)),a=f.angle*Math.PI/360;
 const faces=g.surfaceJoint||g.joints.flatMap(j=>j.g.faces.filter(p=>p.role==='upper-glue'));return faces.every(face=>face.p.every(p=>{
  const d=sub(p,origin),u=dot(d,f.X),v=dot(d,f.Y),z=dot(d,f.Z),w=Math.abs(u)*Math.sin(a)+z*Math.cos(a);
  return Math.abs(v)<=x.params.height/2+.02&&w>=-.02&&w<=x.params.width/2+.02&&Math.abs(Math.abs(u)*Math.cos(a)-z*Math.sin(a))<.04;
 }));
}
function sheetRequired(project,x){if(x.type!=='sheet'||!x.parent||!(/^(upper-center|baseglue-|glue-)/.test(x.port)))return null;const g=solve(project,180).groups.find(g=>g.id===x.id);if(!g||(!g.joints?.length&&!g.surfaceJoint?.length)||g.jointMismatch)return null;const f=g.frame,o=add(f.M,mul(f.Y,x.y)),points=(g.surfaceJoint||g.joints.flatMap(j=>j.g.faces.filter(q=>q.role==='upper-glue'))).flatMap(q=>q.p);return {width:Math.ceil(Math.max(...points.map(p=>Math.abs(dot(sub(p,o),f.X))))*20)/10,height:Math.ceil(Math.max(...points.map(p=>Math.abs(dot(sub(p,o),f.Y))))*20)/10};}
function growSheet(project,x){const r=sheetRequired(project,x);if(!r)return;for(const k of ['width','height'])x.params[k]=Math.min(getDef(x.type).params.find(f=>f.key===k).max,Math.max(x.params[k],r[k]));}
function assess(project,options={}){const [W,H]=sizes[project.size],closed=solve(project,0,{assessment:true}),out=[],invalid=[],mount=[],pairs=[],unfolded=[],parentOut=[],crossings=[];for(const x of project.items){const g=closed.groups.find(g=>g.id===x.id);if(!g){invalid.push(x.id);continue}const d=g.dev;if(d.problems.length)invalid.push(x.id);if(g.manualSheet)continue;if(!g.atlas&&g.faces.some(f=>f.p.some(p=>Math.abs(p[0])>.05)))unfolded.push(x.id);
 if(g.faces.some(f=>f.p.some(([a,y,z])=>Math.abs(y)>H/2+.01||z<-.01||z>W/2+.01))||!x.parent&&g.mounts.some(p=>p.some(([a,y])=>Math.abs(a)>W/2+.01||Math.abs(y)>H/2+.01)))out.push(x.id);
 if(x.parent){const parent=project.items.find(p=>p.id===x.parent),pd=development(parent),r=pd.ridge,port=g.frame;
  const map=([u,v])=>port?.net?[port.net.mid+v,port.net.v+port.net.sign*u]:[pd.fold+u,(port.ridgeMid??(r[0]+r[1])/2)+v];
  const paper=supportingRegions(port?.net?(port.net.glue?[port.net.tab]:[pd.poly,port.net.tab]):port?.pairedUpper?pd.topTabs.map(t=>t.p):[pd.poly]);
  if(isFlat(x)){if((g.joints?.length||g.surfaceJoint?.length)&&!sheetContact(g,x))mount.push(x.id);}
  else if(port?.pairedUpper){
   // Upper tabs are actual translated sheet planes; compare the child's flat glue
   // footprint to their unfolded surface, rather than the upright wall outline.
   const opened=solve(project,180),child=opened.groups.find(q=>q.id===x.id),carrier=opened.groups.find(q=>q.id===x.parent),f=child?.frame;
   const region=f&&supportingRegions(carrier.faces.filter(q=>q.role==='upper-glue').map(q=>q.p.map(p=>[dot(sub(p,f.M),f.X),dot(sub(p,f.M),f.Y)])));
   if(!f||child.mounts.some(p=>!coveredPolygon(p,region)))mount.push(x.id);
  }else if(!port||!port.net&&!r||g.mounts.some(p=>!coveredPolygon(p.map(map),paper)))mount.push(x.id);
  const parentGroup=closed.groups.find(p=>p.id===x.parent);
  if(parentOverhang(x,g,parentGroup))parentOut.push(x.id);}

 }
 const boxes=options.pairs===false?[]:closed.groups.map(g=>({id:g.id,b:[1,2].map(i=>[Math.min(...g.faces.flatMap(f=>f.p.map(p=>p[i]))),Math.max(...g.faces.flatMap(f=>f.p.map(p=>p[i])))])}));for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++)if(canAttach(project,boxes[i].id,boxes[j].id)&&canAttach(project,boxes[j].id,boxes[i].id)&&boxes[i].b.every((a,k)=>Math.min(a[1],boxes[j].b[k][1])-Math.max(a[0],boxes[j].b[k][0])>1))pairs.push([boxes[i].id,boxes[j].id]);
 // Check the whole motion at regular poses; the live renderer checks each actual pose too.
 const pending=new Set(project.items.filter(x=>x.parent||x.cuts?.length||isForm(x)&&(Math.abs(formLean(x))>1e-7||pTilt(x)>0&&pTilt(x)<89.99)).map(x=>x.id));
 const limit=maxOpening(project);
 for(let start=0;!options.preview&&start<limit&&pending.size;start+=10){
  const angle=Math.min(start+10,limit),motion=solve(project,angle);
  for(const g of motion.groups)if((g.joints?.length||g.surfaceJoint?.length)&&!sheetContact(g,project.items.find(x=>x.id===g.id))&&!mount.includes(g.id))mount.push(g.id);
  for(const id of paperCrossings(motion,angle))if(pending.delete(id))crossings.push(id);
 }
 return {out,invalid,mount,pairs,unfolded,parentOut,crossings};}
function fieldErrors(project,id,report=assess(project)){
 const x=project.items.find(i=>i.id===id);if(!x)return [];const keys=new Set(),outside=report.out.includes(id),invalid=report.invalid.includes(id),mount=report.mount.includes(id),crossing=report.crossings?.includes(id);if(!outside&&!invalid&&!mount&&!crossing)return [];
 const [W,H]=sizes[project.size],def=getDef(x.type);
 const overflow=p=>{const g=solve(p,0).groups.find(g=>g.id===id);if(!g)return Infinity;let a=0,b=0,c=0;
  for(const f of g.faces)for(const [u,y,z] of f.p){a=Math.max(a,Math.abs(y)-H/2);b=Math.max(b,-z,z-W/2)}
  if(!x.parent)for(const t of g.mounts)for(const [u,y] of t)c=Math.max(c,Math.abs(u)-W/2,Math.abs(y)-H/2);
  return a+b+c;};
 const candidate=(key,value)=>({...project,items:project.items.map(i=>i.id!==id?i:key==='position'?{...i,y:value}:{...i,params:{...i.params,[key]:value}})});
 if(outside){const score=overflow(project);for(const p of def.params){const targets=p.key==='fold'?[50]:[p.min];if(targets.some(v=>overflow(candidate(p.key,v))<score-.01))keys.add(p.key)}if(overflow(candidate('position',0))<score-.01)keys.add('position');if(!keys.size){keys.add('width');keys.add('height');}}
 if(invalid){const p=x.params;if(x.type==='arch'){if(p.archWidth>p.width/p.count-4)keys.add('archWidth');if(p.archHeight>p.height-4)keys.add('archHeight');if(!keys.size)keys.add('width')}else if(x.type==='silhouette')keys.add('fold');else keys.add('width');}
 if(mount){if(x.y)keys.add('position');keys.add('width');}
 if(crossing){keys.add('height');keys.add('width');if(x.y)keys.add('position');}
 return [...keys];
}
// A local check only needs the detail and the chain of paper folds that carries it.
function chain(project,x){const items=[],seen=new Set();function visit(x){if(!x||seen.has(x.id))return;seen.add(x.id);for(const id of parents(x))visit(project.items.find(p=>p.id===id));items.push(x);}visit(x);return {...project,items};}
function fits(project,x){const r=assess(chain(project,x),{pairs:false});return ![r.out,r.invalid,r.mount,r.unfolded,r.crossings].some(a=>a.includes(x.id));}
function foldLength(project,x){if(x.type==='sheet'&&x.port==='upper-center'&&x.parent)return solve(project,180).groups.find(g=>g.id===x.id)?.frame?.length||0;if(!x.parent)return sizes[project.size][1];const p=project.items.find(p=>p.id===x.parent);if(!p)return 0;return instance(p,180).ports.find(p=>p.id===(x.port||'ridge'))?.length||0;}
function parameterMinimum(x,key){let p=getDef(x.type).params.find(p=>p.key===key),m=p.min;const a=x.params;
 if(x.type==='arch'&&key==='width')m=Math.max(m,a.count*(a.archWidth+4));
 if(x.type==='arch'&&key==='height')m=Math.max(m,a.archHeight+4);
 return Math.min(p.max,m);
}
function scaleParams(x,amount){const d=getDef(x.type),p={...x.params};for(const f of d.params)if(f.unit==='mm')p[f.key]=clamp(Math.round(x.params[f.key]*amount*10)/10,f.min,f.max);
 if(x.type==='arch'){p.width=Math.max(p.width,p.count*6);p.height=Math.max(p.height,6);p.archWidth=Math.min(p.archWidth,Math.max(2,p.width/p.count-4));p.archHeight=Math.min(p.archHeight,Math.max(2,p.height-4));}
 return p;
}
function glueCenter(x){if(x.type==='sheet'||x.port==='upper-center')return 0;const ys=instance({...x,y:0},180).mounts.flat().map(p=>p[1]);return ys.length?(Math.min(...ys)+Math.max(...ys))/2:0;}
function centerAttachment(x,target=0){x.y=target-glueCenter(x);return x.y;}
function fitItem(project,x,{maximize=false,center=false,slot=null,glueCentered=false,glueTarget=0}={}){
 const old={y:x.y,params:{...x.params}},L=foldLength(project,x),mid=slot?.mid??(glueCentered?glueTarget:0);
 const y=clamp(center?mid:x.y,-L/2,L/2);x.y=y;
 const original={...x,params:old.params};
 const footprint=()=>instance({...x,y:0},0).faces.flatMap(f=>f.p.map(p=>p[1]));
 const inSlot=()=>{if(!slot)return true;const ys=footprint().map(v=>v+x.y);return ys.every(v=>v>=slot.lo-.001&&v<=slot.hi+.001);};
 const valid=()=>inSlot()&&fits(project,x);
 const centerNow=()=>{if(center){if(glueCentered)centerAttachment(x,mid);else{const ys=footprint();x.y=clamp(mid-(Math.min(...ys)+Math.max(...ys))/2,-L/2,L/2);}}};
 const apply=k=>{x.params=scaleParams(original,k);centerNow();growSheet(project,x);return valid();};
 centerNow();growSheet(project,x);if(!maximize&&valid())return true;
 const minScale=0, maxScale=Math.min(...getDef(x.type).params.filter(f=>f.unit==='mm'&&['width','height'].includes(f.key)).map(f=>f.max/old.params[f.key]));
 // Prefer the requested point. Search inward only if even the minimum cannot fit there.
 const positions=[y,...(!center?Array.from({length:20},(_,i)=>y+(mid-y)*(i+1)/20):[])];
 const top=maximize?maxScale:1;
 for(const pos of positions){
  x.y=pos;if(apply(top))return true;
  // Not every contour is valid at the absolute minimum (e.g. narrow silhouettes).
  // First find a feasible scale and then expand it to the nearest upper boundary.
  let upper=top,lower=null;
  if(apply(minScale))lower=0;
  else {for(let i=1;i<=12;i++){const amount=top*(12-i)/12;if(apply(amount)){lower=amount;upper=top*(13-i)/12;break;}}}
  if(lower===null)continue;
  let lo=lower,hi=upper;for(let i=0;i<12;i++){const mid=(lo+hi)/2;if(apply(mid))lo=mid;else hi=mid;}
  if(apply(lo))return true;
 }
 x.y=old.y;x.params=old.params;return false;
}
// Maximize selected mechanisms against the whole closed card, not the outline of
// their carrier. Joint scaling reserves room for descendants before individual growth.
function fitSelection(project,selection){
 const chosen=new Set(selection??project.items.map(x=>x.id)),ordered=[],pending=new Set(project.items.map(x=>x.id));
 while(pending.size){let n=pending.size;for(const x of project.items){if(!pending.has(x.id)||parents(x).some(id=>pending.has(id)))continue;ordered.push(x);pending.delete(x.id);}if(n===pending.size)break;}
 const targets=ordered.filter(x=>chosen.has(x.id));if(!targets.length)return [];
 const original=new Map(ordered.map(x=>[x.id,{y:x.y,params:{...x.params}}]));
 const snapshot=()=>targets.map(x=>[x,x.y,{...x.params}]),restore=state=>state.forEach(([x,y,params])=>{x.y=y;x.params={...params}});
 const faults=r=>new Set([r.out,r.invalid,r.mount,r.unfolded,r.crossings].flat());
 const previousBad=faults(assess(project,{pairs:false}));
 const relevant=new Set(targets.map(x=>x.id));for(const x of ordered)if(parents(x).some(id=>relevant.has(id))&&!previousBad.has(x.id))relevant.add(x.id);
 const siblings=new Map(targets.map(x=>[x.id,ordered.filter(p=>p.parent===x.parent&&(p.port||'ridge')===(x.port||'ridge')).sort((a,b)=>original.get(a.id).y-original.get(b.id).y)]));
 const slot=x=>{const group=siblings.get(x.id),L=foldLength(project,x),n=group.length,i=group.indexOf(x);return {lo:-L/2+i*L/n,hi:-L/2+(i+1)*L/n,mid:-L/2+(i+.5)*L/n}};
 const layout=()=>{for(const x of targets){const s=slot(x);if(x.parent)centerAttachment(x,x.type==='sheet'&&x.port==='upper-center'?0:s.mid);else{const ys=instance({...x,y:0},0).faces.flatMap(f=>f.p.map(p=>p[1]));x.y=s.mid-(Math.min(...ys)+Math.max(...ys))/2;}growSheet(project,x);}};
 const valid=()=>{for(const x of targets){if(!x.parent&&siblings.get(x.id).length>1){const s=slot(x),ys=instance(x,0).faces.flatMap(f=>f.p.map(p=>p[1]));if(ys.some(y=>y<s.lo-.01||y>s.hi+.01))return false;}}const bad=faults(assess(project,{pairs:false}));return [...relevant].every(id=>!bad.has(id));};
 const maxFactor=x=>Math.max(...getDef(x.type).params.filter(f=>f.key==='width'||f.key==='height').map(f=>f.max/x.params[f.key]));
 const base=snapshot(),scaled=(state,k)=>{for(const [x,y,params] of state)x.params=scaleParams({...x,params},k);layout();return valid();};
 // Find a valid shared scale. Search downwards first to preserve the existing proportions.
 let good=null;const top=Math.max(1,...targets.map(maxFactor));
 for(const k of [1,...Array.from({length:16},(_,i)=>Math.pow(.8,i+1)),0,...Array.from({length:10},(_,i)=>Math.pow(top,(i+1)/10))]){if(scaled(base,k)){good=k;break;}}
 if(good!==null){let lo=good,hi=top;if(!scaled(base,top)){for(let i=0;i<13;i++){const k=(lo+hi)/2;if(scaled(base,k))lo=k;else hi=k;}scaled(base,lo);}
 }else{
  restore(base);layout();
  for(const x of targets){const s=slot(x);fitItem(project,x,{maximize:true,center:true,glueCentered:!!x.parent,glueTarget:s.mid,slot:!x.parent&&siblings.get(x.id).length>1?s:null});}
  if(!valid()){const bad=faults(assess(project,{pairs:false}));if([...relevant].some(id=>!chosen.has(id)&&bad.has(id))){restore(base);return targets.map(x=>x.id);}const failed=targets.filter(x=>bad.has(x.id)).map(x=>x.id);return failed.length?failed:targets.map(x=>x.id);}
 }
 // Refine each part independently while keeping every already fitted joint valid.
 // Two passes allow a larger carrier to free room for its children.
 for(let pass=0;pass<2;pass++)for(const x of targets){
  const state=snapshot(),params={...x.params},cap=maxFactor(x);const tryScale=k=>{x.params=scaleParams({...x,params},k);layout();return valid();};
  let lo=1,hi=cap;if(cap<=1)continue;
  if(!tryScale(hi)){for(let i=0;i<12;i++){const k=(lo+hi)/2;if(tryScale(k))lo=k;else hi=k;}if(!tryScale(lo))restore(state);}
 }
 const bad=faults(assess(project,{pairs:false}));return targets.filter(x=>bad.has(x.id)).map(x=>x.id);
}
function fitAll(project,{maximize=false,selection=null}={}){
 if(maximize)return fitSelection(project,selection);
 const pending=new Set(project.items.map(x=>x.id)),failed=[],originalY=new Map(project.items.map(x=>[x.id,x.y]));
 while(pending.size){let progress=false;for(const x of project.items){
  if(!pending.has(x.id)||x.parent&&parents(x).some(id=>pending.has(id)))continue;
  const siblings=project.items.filter(p=>p.parent===x.parent&&(p.port||'ridge')===(x.port||'ridge')).sort((a,b)=>originalY.get(a.id)-originalY.get(b.id)),L=foldLength(project,x),index=siblings.indexOf(x);
  const step=L/siblings.length,slot=maximize?{lo:-L/2+index*step,hi:-L/2+(index+1)*step,mid:-L/2+(index+.5)*step}:null;
  if(!fitItem(project,x,{maximize,center:maximize,slot,glueCentered:!!x.parent}))failed.push(x.id);
  pending.delete(x.id);progress=true;
 }if(!progress)break;}
 return failed;
}
function paramLimit(project,x,key){
 const f=getDef(x.type).params.find(f=>f.key===key),min=parameterMinimum(x,key),old=x.params[key];if(!fits(project,x))return {min:f.min,max:f.max};
 const center=x.y+glueCenter(x);const valid=v=>{const copy={...x,params:{...x.params,[key]:v}};if(x.parent)centerAttachment(copy,center);return fits({...project,items:project.items.map(p=>p.id===x.id?copy:p)},copy)};
 const step=f.unit==='mm'?.1:1;let lo=old,hi=f.max,max=f.max,lower=min;
 if(!valid(hi)){for(let i=0;i<11;i++){let m=(lo+hi)/2;if(valid(m))lo=m;else hi=m;}max=Math.max(old,Math.round(Math.floor(lo/step+1e-8)*step*10)/10);}
 if(!valid(min)){lo=min;hi=old;for(let i=0;i<11;i++){const m=(lo+hi)/2;if(valid(m))hi=m;else lo=m;}lower=Math.min(old,Math.round(Math.ceil(hi/step-1e-8)*step*10)/10);}
 return {min:lower,max};
}
function limitedParam(project,x,key,value){
 const f=getDef(x.type).params.find(f=>f.key===key),old=x.params[key],target=clamp(value,parameterMinimum(x,key),f.max);
 const center=x.y+glueCenter(x),apply=v=>{x.params[key]=v;if(x.parent)centerAttachment(x,center);return fits(project,x);};
 if(apply(target))return target;
 if(!apply(old)){apply(target);return target;}
 let good=old,bad=target;for(let i=0;i<12;i++){let mid=(good+bad)/2;if(apply(mid))good=mid;else bad=mid;}
 const step=f.unit==='mm'?.1:1;let rounded=target>=old?Math.round(Math.floor(good/step+1e-8)*step*10)/10:Math.round(Math.ceil(good/step-1e-8)*step*10)/10;if(!apply(rounded))apply(old);return x.params[key];
}
// Deterministic disjoint rectangles in millimetres. A candidate fits exactly
// or rotates through 90 degrees. There is no scaling, splitting or cropping.
// The part index keeps repeated shapes and arbitrary outlines distinct.
function layoutPrintSheets(size,parts){
 if(!Object.hasOwn(sizes,size))throw RangeError('Unknown paper format');
 const [W,H]=sizes[size],margin=8,gap=3,eps=1e-8,sheets=[],unplaced=[];
 const ordered=parts.map(({w,h},index)=>{
  if(![w,h].every(n=>Number.isFinite(n)&&n>0))throw RangeError('Invalid net dimensions');
  return {w,h,index};
 }).sort((a,b)=>b.w*b.h-a.w*a.h||a.index-b.index);
 for(const part of ordered){
  let best=null;
  for(let sheet=0;sheet<=sheets.length&&!best;sheet++){
   const free=sheets[sheet]?.free??[{x:margin,y:margin,w:W-2*margin,h:H-2*margin}];
   for(const [index,r] of free.entries())for(const rotated of [false,true]){
    const w=rotated?part.h:part.w,h=rotated?part.w:part.h;
    if(w>r.w+eps||h>r.h+eps)continue;
    const score=r.w*r.h-w*h,short=Math.min(r.w-w,r.h-h);
    if(!best||score<best.score||score===best.score&&short<best.short){
     best={sheet,index,r,w,h,rotated,score,short};
    }
   }
  }
  if(!best){unplaced.push(part.index);continue}
  const {sheet,index,r,w,h,rotated}=best;
  if(!sheets[sheet])sheets.push({free:[r],placements:[]});
  const page=sheets[sheet];
  page.placements.push({index:part.index,x:r.x,y:r.y,w,h,rotated});
  // Split along the longer remainder. Free areas stay disjoint, even on
  // sheets containing thin tabs, concave silhouettes and hand-drawn cuts.
  const rw=r.w-w-gap,rh=r.h-h-gap,vertical=rw>rh;
  const right={x:r.x+w+gap,y:r.y,w:rw,h:vertical?r.h:h};
  const below={x:r.x,y:r.y+h+gap,w:vertical?w:r.w,h:rh};
  page.free.splice(index,1,...[right,below].filter(q=>q.w>eps&&q.h>eps));
 }
 return {pages:sheets.map(s=>s.placements),unplaced,margin,gap};
}
root.PaperStudioEngine={layoutPrintSheets,paperThicknessForGsm,manualSheet,hasManualSheet,atlasInfo,isForm,isFlat,isParallel,anchorDistance,parallelSection,parallelOpening,maxOpening,leanLimit,formLean,formTop,contourHeight,syncFormBonds,defs,sizes,MAX_ITEMS,POSITION_LIMIT,parameters,normalize,normalizeCuts,cutKinds,development,portSpecs,instance,solve,assess,canAttach,contains,fieldErrors,paperCrossings,vFoldContacts,parents,sheetContact,sheetRequired,growSheet,coveredPolygon,supportingRegions,fits,foldLength,fitItem,fitAll,paramLimit,limitedParam,glueCenter,centerAttachment};
})(typeof window!=='undefined'?window:globalThis);
