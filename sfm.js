import {extractFeatures,crossMatches} from './features.js';
import {Matcher} from './gpu-match.js';
import {robustEssential,recoverPose,initialCamera,cameraToWorld,worldToCamera,cameraCenter,relativeToWorld,estimateScale} from './geometry.js';
import {norm,sub,mul,median,quantile,add,mv,transpose} from './math.js';
export const PRESETS={fast:{frames:20,width:480,features:700,iterations:400},balanced:{frames:36,width:640,features:1050,iterations:550},detail:{frames:48,width:800,features:1450,iterations:750}};
function spread(matches){const cells=new Set(matches.map(m=>Math.floor((m.a[0]+1)*4)+10*Math.floor((m.a[1]+1)*4)));return cells.size;}
function transformPoint(X){return [X[0],X[2],-X[1]];}
export async function reconstruct(frames,{preset='balanced',fov=68,gpu=true,progress=()=>{}}={}){
 if(frames.length<4)throw Error('Se necesitan al menos 4 fotogramas distintos.');
 const cfg=PRESETS[preset]||PRESETS.balanced,matcher=await Matcher.create(gpu),accepted=[],cloud=[];let previous=null,track=new Map(),rejected=0,pairCount=0,sourceAccepted=new Set();
 try{
 for(let index=0;index<frames.length;index++){
  const frame=frames[index];progress({stage:'Características',current:index+1,total:frames.length,registered:accepted.length,points:cloud.length,engine:matcher.mode});
  const feat=frame.features||extractFeatures(new Uint8ClampedArray(frame.rgba),frame.width,frame.height,cfg.features);frame.rgba=null;
  if(feat.points.length<35){rejected++;continue;}
  if(!previous){previous={feat,pose:initialCamera(),index};accepted.push(previous);sourceAccepted.add(frame.clip??0);continue;}
  const forward=await matcher.nearest(previous.feat.desc,feat.desc),reverse=await matcher.nearest(feat.desc,previous.feat.desc);
  const matches=crossMatches(previous.feat,feat,forward,reverse,fov);
  if(matches.length<25||spread(matches)<4){rejected++;continue;}
  progress({stage:'Estimando poses',current:index+1,total:frames.length,registered:accepted.length,points:cloud.length,engine:matcher.mode,matches:matches.length});
  const focal=(Math.max(feat.width,feat.height)/2)/Math.tan(fov*Math.PI/360),fit=robustEssential(matches,2.3/focal,cfg.iterations,171+index);
  if(!fit){rejected++;continue;}const rel=recoverPose(fit.E,fit.inliers);
  if(!rel||rel.points.length<20||spread(rel.points.map(p=>p.m))<4){rejected++;continue;}
  const scale=pairCount===0?1:estimateScale(rel.points,track,previous.pose);
  if(scale===null){rejected++;continue;}
  const pose=relativeToWorld(previous.pose,rel.R,rel.t,scale),newTrack=new Map(),newPoints=[];
  for(const p of rel.points){
   const known=track.get(p.m.i),local=mul(p.X,scale),world=cameraToWorld(previous.pose,local);
   if(known){const gap=norm(sub(world,known.xyz));if(gap>Math.max(.12,norm(local)*.15))continue;newTrack.set(p.m.j,known);}
   else if(world.every(Number.isFinite)&&norm(local)>scale*.1&&norm(local)<scale*120){
    const q={xyz:world,color:p.m.color,radius:Math.max(.003,Math.min(.12,norm(local)/focal*2.2))};
    newPoints.push(q);newTrack.set(p.m.j,q);
   }
  }
  if(newTrack.size<16){rejected++;continue;}
  cloud.push(...newPoints);track=newTrack;pairCount++;previous={feat,pose,index};accepted.push(previous);sourceAccepted.add(frame.clip??0);
  progress({stage:'Triangulando',current:index+1,total:frames.length,registered:accepted.length,points:cloud.length,engine:matcher.mode});
 }
 if(accepted.length<3||cloud.length<35)throw Error('No se pudo reconstruir una escena conectada. Graba caminando lateralmente, con buena luz y zonas en común. Evita solo girar desde un punto.');
 // Robust bounds remove distant/unstable outliers, without inventing surfaces.
 const xyz=cloud.map(p=>p.xyz),lo=[0,1,2].map(k=>quantile(xyz.map(x=>x[k]),.015)),hi=[0,1,2].map(k=>quantile(xyz.map(x=>x[k]),.985));
 const cleaned=cloud.filter(p=>p.xyz.every((x,k)=>x>=lo[k]&&x<=hi[k]));
 if(cleaned.length<30)throw Error('Reconstrucción insuficiente después de filtrar puntos.');
 const cameras=accepted.map(a=>({frame:a.index,eye:transformPoint(cameraCenter(a.pose)),forward:transformPoint(mv(transpose(a.pose.R),[0,0,1]))}));
 const bounds=[0,1,2].map(k=>hi[k]-lo[k]),span=Math.max(...bounds,.2),factor=3/span;
 const points=cleaned.map(p=>({xyz:mul(transformPoint(p.xyz),factor),color:p.color,radius:Math.max(.003,Math.min(.09,p.radius*factor))}));
 for(const c of cameras)c.eye=mul(c.eye,factor);
 const stats={frames:frames.length,registered:accepted.length,rejected,points:points.length,pairs:pairCount,clips:sourceAccepted.size,totalClips:new Set(frames.map(f=>f.clip??0)).size,engine:matcher.usedGPU?(matcher.device?'WebGPU (matching)':'WebGPU + CPU de respaldo'):'CPU',fov,quality:preset,scale:'arbitraria',kind:'nube de puntos fotogramétrica (no Gaussian Splatting entrenado)'};
 return {points,cameras,stats};
 }finally{matcher.close();}
}
