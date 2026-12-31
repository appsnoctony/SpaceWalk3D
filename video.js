import {PRESETS} from './sfm.js';
function event(target,types,signal,timeout=15000){
 return new Promise((resolve,reject)=>{
  const cleanup=()=>{clearTimeout(timer);for(const t of types)target.removeEventListener(t,ok);target.removeEventListener('error',bad);signal?.removeEventListener('abort',abort);};
  const ok=()=>{cleanup();resolve();},bad=()=>{cleanup();reject(Error('El navegador no pudo decodificar el video.'));},abort=()=>{cleanup();reject(new DOMException('Cancelado','AbortError'));};
  const timer=setTimeout(()=>{cleanup();reject(Error('Tiempo de espera agotado al leer el video.'));},timeout);
  if(signal?.aborted){abort();return;}for(const t of types)target.addEventListener(t,ok,{once:true});target.addEventListener('error',bad,{once:true});signal?.addEventListener('abort',abort,{once:true});
 });
}
export function planSamples(duration,count,start=0){
 if(!Number.isFinite(duration)||duration<.55||start>=duration-.1)return [];
 const end=Math.min(duration-.07,start+Math.max(.1,(count-1)*.7)),length=end-start;
 const n=Math.min(count,Math.max(2,Math.floor(length/.18)+1));
 return Array.from({length:n},(_,i)=>start+i*length/Math.max(1,n-1));
}
export async function extractFrames(clips,{preset='balanced',start=0,signal,progress=()=>{}}={}){
 const cfg=PRESETS[preset]||PRESETS.balanced;if(!clips.length)throw Error('No hay videos seleccionados.');
 if(clips.length>6)throw Error('Selecciona hasta seis clips para esta prueba local.');
 const budget=Math.floor(cfg.frames/clips.length),frames=[],ranges=[];
 if(budget<4)throw Error('Usa menos clips o una calidad mayor.');
 const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx)throw Error('Canvas 2D no disponible.');
 for(let ci=0;ci<clips.length;ci++){
  if(signal?.aborted)throw new DOMException('Cancelado','AbortError');
  const clip=clips[ci],url=URL.createObjectURL(clip.blob),video=document.createElement('video');video.muted=true;video.playsInline=true;video.preload='auto';
  try{
   const loaded=event(video,['loadeddata'],signal,25000);video.src=url;video.load();await loaded;
   let duration=video.duration;
   // MediaRecorder WebM can omit duration. Recover from clip metadata or media seek.
   if(!Number.isFinite(duration)&&clip.duration>0)duration=clip.duration/1000;
   if(!Number.isFinite(duration)){
    try{const done=event(video,['seeked','durationchange'],signal,8000);video.currentTime=1e9;await done;duration=video.duration;}catch(e){if(signal?.aborted)throw e;}
   }
   if(!Number.isFinite(duration))throw Error('Duración no disponible. Importa una copia MP4 con duración válida.');
   const times=planSamples(duration,budget,start);
   if(times.length<4)throw Error('El segmento seleccionado es demasiado corto. Elige otro inicio o un video de mayor duración.');
   const scale=Math.min(1,cfg.width/Math.max(video.videoWidth,video.videoHeight));canvas.width=Math.round(video.videoWidth*scale);canvas.height=Math.round(video.videoHeight*scale);
   if(canvas.width<80||canvas.height<80)throw Error('Resolución insuficiente.');
   const first=frames.length;
   for(const t of times){
    if(signal?.aborted)throw new DOMException('Cancelado','AbortError');
    if(Math.abs(video.currentTime-t)>.025||video.seeking){const seek=event(video,['seeked'],signal);video.currentTime=t;await seek;}
    if(video.readyState<2)await event(video,['loadeddata','canplay'],signal);
    ctx.drawImage(video,0,0,canvas.width,canvas.height);const px=ctx.getImageData(0,0,canvas.width,canvas.height);
    frames.push({rgba:px.data.buffer,width:canvas.width,height:canvas.height,time:t,clip:ci});
    progress({stage:'Extrayendo fotogramas',current:frames.length,total:cfg.frames,registered:0,points:0,engine:'Decodificación local'});
    await new Promise(resolve=>setTimeout(resolve,0));
   }
   ranges.push({name:clip.name,from:times[0],to:times[times.length-1],duration,frames:frames.length-first});
  }finally{video.pause();video.removeAttribute('src');video.load();URL.revokeObjectURL(url);}
 }
 return {frames,ranges};
}
export async function runLocal(clips,{preset='balanced',fov=68,gpu=true,start=0,signal,progress=()=>{}}={}){
 const {frames,ranges}=await extractFrames(clips,{preset,start,signal,progress});
 if(signal?.aborted)throw new DOMException('Cancelado','AbortError');
 return new Promise((resolve,reject)=>{
  const worker=new Worker(new URL('./reconstruct-worker.js',import.meta.url),{type:'module'});
  const finish=(fn,value)=>{clearTimeout(timer);worker.terminate();signal?.removeEventListener('abort',abort);fn(value);};
  const abort=()=>finish(reject,new DOMException('Cancelado','AbortError'));
  const timer=setTimeout(()=>finish(reject,Error('Tiempo límite de 8 minutos. Prueba calidad rápida o menos clips.')),480000);
  signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted){abort();return;}
  worker.onmessage=({data})=>{if(data.type==='progress')progress(data.info);else if(data.type==='error')finish(reject,Error(data.message));else if(data.type==='result')finish(resolve,{...data,ranges});};
  worker.onerror=e=>finish(reject,Error(e.message||'No se pudo iniciar el worker local.'));
  worker.postMessage({frames,options:{preset,fov,gpu}},frames.map(f=>f.rgba));
 });
}
