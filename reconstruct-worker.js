import {reconstruct} from './sfm.js';
import {encodePLY} from './export.js';
self.onmessage=async({data})=>{
 try{
 const result=await reconstruct(data.frames,{...data.options,progress:info=>self.postMessage({type:'progress',info})});
 const ply=encodePLY(result.points);self.postMessage({type:'result',ply,cameras:result.cameras,stats:result.stats},[ply]);
 }catch(e){self.postMessage({type:'error',message:e.message||String(e)});}
};
