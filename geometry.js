import {dot,add,sub,mul,norm,unit,cross,eye,transpose,mv,mm,columns,det,eigSym,median,random} from './math.js';
function normalize(points){const n=points.length,c=[points.reduce((s,p)=>s+p[0],0)/n,points.reduce((s,p)=>s+p[1],0)/n],avg=points.reduce((s,p)=>s+Math.hypot(p[0]-c[0],p[1]-c[1]),0)/n;const k=Math.SQRT2/Math.max(avg,1e-8);return {p:points.map(p=>[(p[0]-c[0])*k,(p[1]-c[1])*k]),T:[k,0,-k*c[0],0,k,-k*c[1],0,0,1]};}
function svdEssential(E){
 const e=eigSym(mm(transpose(E),E),3).reverse(),s=e.map(x=>Math.sqrt(Math.max(0,x.value)));
 if(s[1]<1e-9||s[0]/s[1]>30)return null;
 const v0=unit(e[0].vector),v1=unit(e[1].vector),v2=unit(cross(v0,v1)),V=columns(v0,v1,v2);
 const u0=unit(mv(E,v0)),raw=mv(E,v1),u1=unit(sub(raw,mul(u0,dot(raw,u0)))),u2=unit(cross(u0,u1)),U=columns(u0,u1,u2);
 return {U,V,E:mm(mm(U,[1,0,0,0,1,0,0,0,0]),transpose(V))};
}
export function estimateEssential(matches){
 if(matches.length<8)return null;
 const a=normalize(matches.map(m=>m.a)),b=normalize(matches.map(m=>m.b)),ata=new Float64Array(81);
 for(let i=0;i<matches.length;i++){const [x,y]=a.p[i],[u,v]=b.p[i],row=[u*x,u*y,u,v*x,v*y,v,x,y,1];for(let r=0;r<9;r++)for(let c=r;c<9;c++){ata[r*9+c]+=row[r]*row[c];if(c!==r)ata[c*9+r]=ata[r*9+c];}}
 const e=eigSym(ata,9);if(e[1].value<1e-10)return null;
 const F=mm(mm(transpose(b.T),e[0].vector),a.T);return svdEssential(F)?.E||null;
}
export function sampson(E,m){const x=[...m.a,1],y=[...m.b,1],l=mv(E,x),k=mv(transpose(E),y);return dot(y,l)**2/(l[0]**2+l[1]**2+k[0]**2+k[1]**2+1e-15);}
export function robustEssential(matches,threshold=.0035,iterations=600,seed=123){
 if(matches.length<16)return null;
 const rng=random(seed),cut=threshold**2;let best=null,bestScore=Infinity,bestIn=[];
 for(let k=0;k<iterations;k++){
  const chosen=new Set();while(chosen.size<8)chosen.add(Math.floor(rng()*matches.length));
  const E=estimateEssential([...chosen].map(i=>matches[i]));if(!E)continue;
  let score=0;const inliers=[];for(let i=0;i<matches.length;i++){const err=sampson(E,matches[i]);score+=Math.min(err,cut);if(err<cut)inliers.push(matches[i]);}
  if(inliers.length>bestIn.length||(inliers.length===bestIn.length&&score<bestScore)){best=E;bestScore=score;bestIn=inliers;if(bestIn.length>matches.length*.94&&k>30)break;}
 }
 if(bestIn.length<16||bestIn.length<matches.length*.23)return null;
 // Refit; retain the original consensus if rank correction degrades it.
 for(let k=0;k<2;k++){const E=estimateEssential(bestIn);if(!E)break;const next=matches.filter(m=>sampson(E,m)<cut);if(next.length<bestIn.length*.85)break;best=E;bestIn=next;}
 return {E:best,inliers:bestIn};
}
// Camera 1 at origin, camera 2 extrinsics R,t. Rays intersect by closest approach.
export function triangulate(m,R,t,threshold=.009){
 const Rt=transpose(R),C=mul(mv(Rt,t),-1),d1=unit([...m.a,1]),d2=unit(mv(Rt,[...m.b,1])),c=dot(d1,d2),den=1-c*c;
 if(den<1e-5)return null;
 const v=dot(d1,C),w=dot(d2,C),l=(v-c*w)/den,k=(c*v-w)/den;
 if(l<=0||k<=0)return null;
 const X=mul(add(mul(d1,l),add(C,mul(d2,k))),.5),Y=add(mv(R,X),t);
 if(X[2]<=.05||Y[2]<=.05||norm(X)>1000)return null;
 const err=Math.hypot(X[0]/X[2]-m.a[0],X[1]/X[2]-m.a[1],Y[0]/Y[2]-m.b[0],Y[1]/Y[2]-m.b[1]);
 if(err>threshold)return null;
 const angle=Math.acos(Math.max(-1,Math.min(1,c)))*180/Math.PI;
 if(angle<.6)return null;
 return {X,angle,error:err};
}
export function recoverPose(E,matches){
 const sv=svdEssential(E);if(!sv)return null;const {U,V}=sv,W=[0,-1,0,1,0,0,0,0,1];
 let best=null;
 for(const A of [W,transpose(W)]){let R=mm(mm(U,A),transpose(V));if(det(R)<0)R=mul(R,-1);
  for(const sign of [1,-1]){const t=[U[2]*sign,U[5]*sign,U[8]*sign],points=[];for(const m of matches){const p=triangulate(m,R,t);if(p)points.push({...p,m});}if(!best||points.length>best.points.length)best={R,t,points};}}
 if(!best||best.points.length<16||best.points.length<matches.length*.5||median(best.points.map(p=>p.angle))<1.0)return null;
 return best;
}
export function worldToCamera(p,X){return add(mv(p.R,X),p.t);}
export function cameraToWorld(p,X){return mv(transpose(p.R),sub(X,p.t));}
export const cameraCenter=p=>cameraToWorld(p,[0,0,0]);
export function relativeToWorld(previous,R,t,scale){return {R:mm(R,previous.R),t:add(mv(R,previous.t),mul(t,scale))};}
export const initialCamera=()=>({R:eye(),t:[0,0,0]});
export function estimateScale(points,track,previous){
 const candidates=[];for(const p of points){const known=track.get(p.m.i);if(!known)continue;const X=worldToCamera(previous,known.xyz),s=dot(X,p.X)/(dot(p.X,p.X)||1);if(s>.015&&s<80&&norm(sub(X,mul(p.X,s)))/Math.max(norm(X),.01)<.12)candidates.push(s);}
 if(candidates.length<6)return null;const s=median(candidates),consistent=candidates.filter(x=>Math.abs(Math.log(x/s))<.32);if(consistent.length<6||consistent.length<candidates.length*.55)return null;return median(consistent);
}
