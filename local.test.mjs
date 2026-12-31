import {test} from 'node:test';
import assert from 'node:assert/strict';
import {random,add,mv,dot,unit,norm,sub,eye} from '../docs/local/math.js';
import {robustEssential,recoverPose,estimateScale,initialCamera} from '../docs/local/geometry.js';
import {extractFeatures,nearestCPU,crossMatches,popcount} from '../docs/local/features.js';
import {reconstruct} from '../docs/local/sfm.js';
import {encodePLY} from '../docs/local/export.js';
import {parsePLY} from '../docs/ply.js';
import {planSamples} from '../docs/local/video.js';
const rnd=random(77);
const points=Array.from({length:180},()=>[(rnd()-.5)*6,(rnd()-.5)*4,4+rnd()*5]);
const w=640,h=480,f=(w/2)/Math.tan(68*Math.PI/360);
const project=(X,t)=>{const a=add(X,t);return [a[0]/a[2],a[1]/a[2]];};
test('essential RANSAC recovers calibrated pose despite outliers',()=>{
 const a=[0,0,0],b=[-.65,.04,.11],matches=points.map((X,i)=>({i,j:i,a:project(X,a),b:project(X,b)}));
 for(let i=0;i<35;i++)matches[i].b=[rnd()-.5,rnd()-.5];
 const fit=robustEssential(matches,.002,650);assert.ok(fit.inliers.length>=130);
 const p=recoverPose(fit.E,fit.inliers);assert.ok(p.points.length>=125);assert.ok(dot(unit(p.t),unit(b))>.98);
});
test('shared tracks recover scale rather than assigning every camera the same baseline',()=>{
 const known=new Map(),pts=points.slice(0,30).map((X,i)=>{known.set(i,{xyz:X});return {X:X.map(x=>x/2.4),m:{i}};});
 assert.ok(Math.abs(estimateScale(pts,known,initialCamera())-2.4)<1e-7);
 assert.equal(estimateScale(pts,new Map(),initialCamera()),null);
});
test('binary descriptor matching and true feature extraction',()=>{
 assert.equal(popcount(0xffffffff),32);assert.equal(popcount(7),3);
 const a=new Uint32Array(16);a.fill(0xffffffff,8);const b=new Uint32Array(16);b.fill(0xffffffff,0,8);
 assert.deepEqual([...nearestCPU(a,b)],[1,0,256,0,0,256]);
 const size=160;const image=new Uint8ClampedArray(size*size*4);
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){let i=(y*size+x)*4,v=((x>>3)+(y>>3))%2?245:10;image.set([v,v,v,255],i);}
 const f=extractFeatures(image,size,size,150);assert.ok(f.points.length>30);assert.equal(f.desc.length,f.points.length*8);
});
function makeFrame(offset){
 const data=[],desc=[];for(let i=0;i<points.length;i++){const X=points[i],p=project(X,[-offset,0,0]),x=p[0]*f+w/2,y=p[1]*f+h/2; if(x<15||x>w-15||y<15||y>h-15)continue;data.push({x,y,color:[.3,.6,.8]});const r=random(i+199);for(let k=0;k<8;k++)desc.push(Math.floor(r()*4294967296));}
 return {width:w,height:h,clip:0,features:{width:w,height:h,points:data,desc:Uint32Array.from(desc)}};
}
test('multi-view reconstruction builds connected cameras and viewable PLY from correspondences',async()=>{
 const frames=[0,.45,.9,1.35,1.8].map(makeFrame);
 const out=await reconstruct(frames,{gpu:false,preset:'fast'});assert.ok(out.stats.registered>=4);assert.ok(out.stats.points>65);assert.equal(out.stats.engine,'CPU');
 assert.ok(norm(sub(out.cameras[0].eye,out.cameras.at(-1).eye))>.1);
 const parsed=parsePLY(encodePLY(out.points));assert.equal(parsed.count,out.stats.points);
});
test('pure rotation/no baseline fails explicitly',async()=>{
 const frames=[0,0,0,0].map(makeFrame);
 await assert.rejects(reconstruct(frames,{gpu:false,preset:'fast'}),/No se pudo reconstruir/);
});
test('frame plan bounded to short segments and requested start',()=>{
 const times=planSamples(115,20,8);assert.equal(times.length,20);assert.equal(times[0],8);assert.ok(times.at(-1)<=22);assert.equal(planSamples(2,20,3).length,0);
});
test('feature matching uses camera focal and correspondence indices',()=>{
 const a=makeFrame(0).features,b=makeFrame(.45).features;const matches=crossMatches(a,b,nearestCPU(a.desc,b.desc),nearestCPU(b.desc,a.desc),68);assert.ok(matches.length>130);
});
test('end-to-end raster feature extraction, matching, poses and triangulation',async()=>{
 const w=480,h=360,f=w/2/Math.tan(68*Math.PI/360),r=random(55),land=[];
 for(let y=35;y<h-35;y+=37)for(let x=35;x<w-35;x+=37){const z=4+r()*4,pat=Array.from({length:81},()=>r()>.5?240:15);land.push({X:(x-w/2)*z/f,Y:(y-h/2)*z/f,z,pat});}
 function frame(move){const pix=new Uint8ClampedArray(w*h*4);for(let i=0;i<pix.length;i+=4)pix.set([65,65,65,255],i);
 for(const p of land){const x=Math.round((p.X-move)/p.z*f+w/2),y=Math.round(p.Y/p.z*f+h/2);for(let j=-13;j<=13;j++)for(let i=-13;i<=13;i++){if(x+i<0||x+i>=w||y+j<0||y+j>=h)continue;const v=p.pat[Math.floor((j+13)/3)*9+Math.floor((i+13)/3)];pix.set([v,v,v,255],((y+j)*w+x+i)*4);}}return {width:w,height:h,rgba:pix.buffer,clip:0};}
 const out=await reconstruct([0,.25,.5,.75,1].map(frame),{preset:'fast',gpu:false});
 assert.ok(out.stats.registered>=4);assert.ok(out.stats.points>300);assert.ok(parsePLY(encodePLY(out.points)).count>300);
});
