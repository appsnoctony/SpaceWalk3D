import {CaptureGuide,chooseMime,videoExtension} from './guide.js?v=031';
import * as store from './storage.js?v=031';
import {makeZip} from './zip.js?v=031';
import {runLocal} from './video.js?v=031';
import {parsePLY} from './ply.js?v=031';
import {Renderer} from './renderer.js?v=031';
const $=id=>document.getElementById(id);
let db,project=null,clips=[],tab='projects',stream=null,recorder=null,recording=false,finalizing=false,cameraPending=false,started=0,clock=null,chunks=[],recordBytes=0,sensorReady=false,sensorTime=0,sensorTimer=null,guide=new CaptureGuide(),renderer=null,busy=false,noticeTimer,installPrompt=null,viewGeneration=0;
let localModel=null,localAbort=null,poseIndex=0,trajectory=[];
const LIMIT=150*1024*1024,MAX_DURATION=180000,ZIP_LIMIT=300*1024*1024;
function notice(message){$('notice').textContent=message;$('notice').hidden=false;clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>$('notice').hidden=true,7000);}
const guard=fn=>async e=>{e?.preventDefault();try{await fn(e);}catch(err){notice(err.message||String(err));}};
function locked(){return recording||finalizing||busy||cameraPending}
async function openTab(next){
 if(next===tab)return;
 if(locked())throw Error('Espera a que termine la operación actual.');
 if(next==='capture'&&!project){$('project-dialog').showModal();return;}
 if(tab==='capture')closeCamera();
 tab=next;for(const screen of document.querySelectorAll('.screen'))screen.hidden=screen.id!==next+'-screen';
 for(const b of document.querySelectorAll('[data-tab]'))b.classList.toggle('active',b.dataset.tab===next);
 if(next==='projects')await renderProjects();
 if(next==='capture')await renderProject();
 if(next!=='viewer'&&renderer)renderer.keys.clear();
 window.scrollTo(0,0);
}
for(const b of document.querySelectorAll('[data-tab]'))b.onclick=guard(()=>openTab(b.dataset.tab));
function makeButton(text,cls,fn){const b=document.createElement('button');b.textContent=text;b.className=cls;b.onclick=guard(fn);return b;}
const fmt=n=>(n/1048576).toFixed(1)+' MB';
async function renderProjects(){
 if(!db)return;const projects=await store.getProjects(db);$('project-count').textContent=projects.length+' proyectos';
 const items=await Promise.all(projects.map(async p=>{const cs=await store.getClips(db,p.id);const card=document.createElement('div');card.className='project-card';
 const b=makeButton('','project-main',async()=>{if(locked())return;project=p;guide.reset();await openTab('capture');});
 const icon=document.createElement('div');icon.className='project-icon';icon.textContent='◇';const t=document.createElement('span');t.textContent=p.name;const small=document.createElement('small');small.textContent=cs.length+' videos · '+new Date(p.created).toLocaleDateString('es-CR');t.append(small);b.append(icon,t);
 const del=makeButton('Eliminar','danger',async()=>{if(locked())return;if(!confirm('¿Eliminar este inmueble y todos sus videos locales? No se pueden recuperar.'))return;await store.deleteProject(db,p.id);if(project?.id===p.id){project=null;localModel=null;}await renderProjects();});
 card.append(b,del);return card;}));
 if(!items.length){const p=document.createElement('p');p.className='muted';p.textContent='Aún no tienes inmuebles. Crea uno para comenzar.';items.push(p);}
 $('projects').replaceChildren(...items);
}
$('new-project').onclick=guard(()=>{$('new-name').value='';$('project-dialog').showModal();});
$('cancel-project').onclick=()=>$('project-dialog').close();
$('project-form').onsubmit=guard(async()=>{const name=$('new-name').value.trim();if(!name)throw Error('Escribe el nombre del inmueble.');if(!db)throw Error('Almacenamiento no disponible.');project={id:store.id(),name,created:Date.now()};await store.putProject(db,project);guide.reset();$('project-dialog').close();await openTab('capture');});
$('back-projects').onclick=guard(()=>openTab('projects'));
async function renderProject(){
 if(!project)return;clips=await store.getClips(db,project.id);$('project-title').textContent=project.name;$('clip-count').textContent=clips.length+' videos';
 $('clips').replaceChildren(...clips.map((c,i)=>{const row=document.createElement('div');row.className='clip';const info=document.createElement('div');info.textContent=c.name||'Video '+(i+1);const detail=document.createElement('small');detail.textContent=fmt(c.blob.size)+(c.duration?' · '+Math.round(c.duration/1000)+' s':'');info.append(detail);const actions=document.createElement('div');actions.append(makeButton('Descargar','secondary',()=>download(c.blob,c.name)),makeButton('Eliminar','danger',async()=>{if(locked())throw Error('Espera la operación actual.');if(confirm('¿Eliminar este video local?')){await store.deleteClip(db,c.id);await renderProject();}}));row.append(info,actions);return row;}));
 if(!clips.length){const p=document.createElement('p');p.className='muted small';p.textContent='No hay grabaciones todavía.';$('clips').append(p);}
 $('export').disabled=!clips.length||locked();$('local-run').disabled=!clips.length||locked();
 const selector=$('local-clip'),old=selector.value;selector.replaceChildren(new Option('Todos los clips','all'),...clips.map((c,i)=>new Option('Video '+(i+1)+' · '+c.name,c.id)));if([...selector.options].some(o=>o.value===old))selector.value=old;
 localModel=await store.getModel(db,project.id);showLocalModel();
 drawGuide();
}
function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}
async function addClip(blob,name,duration,metadata,target=project){
 if(!target)throw Error('No hay inmueble seleccionado.');
 const c={id:store.id(),projectId:target.id,created:Date.now(),name,blob,duration,metadata};
 try{await store.putClip(db,c);}catch(e){download(blob,name);throw Error('No se pudo guardar el video; intenta descargar la copia de respaldo. Revisa el espacio disponible.');}
}
$('import').onchange=guard(async()=>{if(locked())throw Error('Espera la operación actual.');const files=[...$('import').files];$('import').value='';busy=true;try{for(const f of files){const ext=f.name.split('.').pop().toLowerCase();if(!['mp4','mov','m4v','webm'].includes(ext)){notice('Formato no admitido: '+f.name);continue;}if(f.size>LIMIT||!f.size){notice('Video vacío o mayor de 150 MB: '+f.name);continue;}await addClip(f,'import-'+store.id()+'.'+ext,0,{source:'import'});}}finally{busy=false;await renderProject();}});
$('export').onclick=guard(async()=>{if(locked())return;busy=true;$('export').disabled=true;try{
 const list=await store.getClips(db,project.id);if(list.reduce((n,c)=>n+c.blob.size,0)>ZIP_LIMIT)throw Error('El proyecto supera 300 MB. Descarga los videos individualmente.');
 const manifest={version:1,project:{id:project.id,name:project.name,created:project.created},clips:list.map(({blob,...c})=>({...c,size:blob.size,mime:blob.type})),note:'La cobertura es angular o manual, no espacial.'};
 notice('Preparando ZIP…');const zip=await makeZip([{name:'manifest.json',blob:new Blob([JSON.stringify(manifest,null,2)],{type:'application/json'})},...list.map(c=>({name:'videos/'+c.name,blob:c.blob}))]);download(zip,'spacewalk-'+project.id+'.zip');notice('Proyecto exportado.');
 }finally{busy=false;await renderProject();}});
function cameraButtons(){ $('camera-start').disabled=cameraPending||busy;$('record').disabled=!stream||finalizing||busy;$('camera-stop').disabled=!stream||recording||finalizing;$('record').classList.toggle('recording',recording);$('record').replaceChildren(Object.assign(document.createElement('span'),{className:'record-dot'}),document.createTextNode(recording?' Detener':' Grabar'));$('manual-mark').hidden=!recording||sensorReady;$('sensor-enable').disabled=recording||finalizing||busy;$('guide-reset').disabled=recording||finalizing||busy;$('local-run').disabled=!clips.length||locked();$('export').disabled=!clips.length||locked();}
function drawGuide(){
 const grid=$('grid');if(!grid.children.length)for(let i=0;i<24;i++){const cell=document.createElement('div');cell.className='cell';grid.append(cell);}
 [...grid.children].forEach((c,i)=>{c.classList.toggle('done',guide.hits[i]>=4);c.classList.toggle('active',i===guide.current);});
 $('coverage').textContent=guide.percent+'%';$('coverage-bar').style.width=guide.percent+'%';$('coverage-label').textContent=(sensorReady?'Orientaciones del sensor':'Direcciones marcadas manualmente')+' · no mide superficies.';
 $('sensor-mode').textContent=sensorReady?'Sensor activo':'Guía manual';
 $('direction').textContent=!recording?'Inicia la grabación':sensorReady?guide.message(recording):'Graba otra dirección y marca el sector manualmente';
 $('camera-hint').textContent=guide.fast&&sensorReady?'⚠ Movimiento rápido': 'Camina lentamente y mantén zonas en común.';
}
$('sensor-enable').onclick=guard(async()=>{
 if(!window.DeviceOrientationEvent)throw Error('Este navegador no ofrece sensores. Usa la guía manual.');
 if(typeof DeviceOrientationEvent.requestPermission==='function'){const result=await DeviceOrientationEvent.requestPermission();if(result!=='granted')throw Error('Permiso de sensores no concedido. Usa la guía manual.');}
 window.removeEventListener('deviceorientation',orientation);window.addEventListener('deviceorientation',orientation);
 clearTimeout(sensorTimer);sensorTimer=setTimeout(()=>{if(!sensorReady)notice('No llegaron datos de orientación. Usa la guía manual.');},2000);notice('Buscando datos de orientación…');
});
function orientation(e){
 if(tab!=='capture'||!Number.isFinite(e.alpha)||!Number.isFinite(e.beta))return;
 sensorTime=Date.now();sensorReady=true;guide.sample(e.alpha,e.beta,performance.now(),recording);drawGuide();$('manual-mark').hidden=true;
}
setInterval(()=>{if(sensorReady&&Date.now()-sensorTime>2500){sensorReady=false;guide.manual=true;drawGuide();cameraButtons();}},1000);
$('manual-mark').onclick=guard(()=>{if(guide.mark(recording)){drawGuide();}else notice('Ya completaste las direcciones manuales. Camina y empieza otro clip.');});
$('guide-reset').onclick=()=>{if(!recording&&!finalizing){guide.reset();drawGuide();}};
$('camera-start').onclick=guard(async()=>{
 if(cameraPending||stream||busy)return;
 if(!isSecureContext||!navigator.mediaDevices?.getUserMedia)throw Error('La cámara requiere HTTPS y un navegador compatible. Abre el enlace de GitHub Pages directamente.');
 cameraPending=true;cameraButtons();
 try{stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720},frameRate:{ideal:24,max:30}}});
 $('preview').srcObject=stream;await $('preview').play();$('camera-off').hidden=true;$('camera-guide').hidden=false;drawGuide();}
 catch(e){closeCamera();throw Error('No se pudo abrir la cámara. Revisa permisos del navegador: '+e.message);}
 finally{cameraPending=false;cameraButtons();}
});
function closeCamera(){if(recording||finalizing)return;if(stream){stream.getTracks().forEach(t=>t.stop());stream=null;}$('preview').srcObject=null;$('camera-off').hidden=false;$('camera-guide').hidden=true;window.removeEventListener('deviceorientation',orientation);sensorReady=false;clearTimeout(sensorTimer);cameraButtons();}
$('camera-stop').onclick=()=>closeCamera();
function showTimer(){const sec=Math.floor((Date.now()-started)/1000);$('timer').textContent=String(Math.floor(sec/60)).padStart(2,'0')+':'+String(sec%60).padStart(2,'0');if(Date.now()-started>=MAX_DURATION)stopRecording();}
function stopRecording(){if(recorder&&recorder.state!=='inactive'){recording=false;finalizing=true;recorder.stop();clearInterval(clock);cameraButtons();}}
$('record').onclick=guard(async()=>{
 if(recording){stopRecording();return;}if(!stream||finalizing||busy)return;
 if(!window.MediaRecorder)throw Error('Este navegador no permite grabar video. Puedes importar videos de la cámara del teléfono.');
 const target=project,mime=chooseMime(MediaRecorder);chunks=[];recordBytes=0;guide.reset();started=Date.now();
 const options={videoBitsPerSecond:3000000};if(mime)options.mimeType=mime;
 try{recorder=new MediaRecorder(stream,options);}catch{recorder=new MediaRecorder(stream);}
 recorder.ondataavailable=e=>{if(e.data.size){chunks.push(e.data);recordBytes+=e.data.size;if(recordBytes>=LIMIT)stopRecording();}};
 recorder.onerror=e=>{notice('Error de grabación: '+(e.error?.message||'desconocido'));stopRecording();};
 recorder.onstop=async()=>{
  const elapsed=Date.now()-started;recording=false;finalizing=true;clearInterval(clock);
  const type=recorder.mimeType||chunks[0]?.type||mime||'video/webm';const data=new Blob(chunks,{type});const metadata={source:'camera',coveragePercent:guide.percent,coverageKind:guide.manualUsed?'manual-or-mixed':sensorReady?'angular-estimate':'unknown',directions:[...guide.hits]};chunks=[];
  try{if(!data.size)throw Error('El navegador no generó video.');await addClip(data,'video-'+store.id()+'.'+videoExtension(type),elapsed,metadata,target);notice('Video guardado en este dispositivo.');}
  catch(e){notice(e.message);}finally{finalizing=false;recorder=null;cameraButtons();await renderProject();}
 };
 recorder.start(1000);recording=true;clock=setInterval(showTimer,250);showTimer();cameraButtons();drawGuide();
});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&recording){stopRecording();notice('Grabación pausada al salir de la app.');}});
window.addEventListener('pagehide',()=>{if(recording)stopRecording();stream?.getTracks().forEach(t=>t.stop());});
$('load-diagnostic').onclick=guard(async()=>{if(locked())return;if(!confirm('Se añadirá un video sintético de calibración a este proyecto. Selecciónalo individualmente para no mezclarlo con videos reales.'))return;busy=true;cameraButtons();try{const r=await fetch('./diagnostic.mp4');if(!r.ok)throw Error('Video de diagnóstico no disponible.');await addClip(await r.blob(),'diagnostico-sintetico.mp4',5000,{source:'synthetic-diagnostic'});notice('Video de diagnóstico guardado. Selecciónalo para reconstruir.');}finally{busy=false;cameraButtons();await renderProject();const c=clips.findLast(x=>x.metadata?.source==='synthetic-diagnostic');if(c)$('local-clip').value=c.id;}});
function showLocalModel(){
 const m=localModel;$('local-result').hidden=!m;if(!m)return;
 const t=m.stats;$('local-metrics').textContent=(m.synthetic?'DIAGNÓSTICO SINTÉTICO · ':'')+t.points+' puntos · '+t.registered+'/'+t.frames+' vistas registradas · '+t.clips+'/'+t.totalClips+' clips conectados · '+t.engine;
 $('local-ranges').textContent='Tramos analizados: '+m.ranges.map((r,i)=>'video '+(i+1)+': '+r.from.toFixed(1)+'–'+r.to.toFixed(1)+' s de '+r.duration.toFixed(1)+' s').join('; ')+'. Escala arbitraria; no es una malla ni un splat entrenado.';
}
function localProgress(info){
 $('local-progress').hidden=false;const pct=info.stage==='Extrayendo fotogramas'?Math.round(45*info.current/info.total):45+Math.round(54*info.current/info.total);
 $('local-bar').style.width=Math.max(1,Math.min(99,pct))+'%';$('local-state').textContent=info.stage+' · '+info.current+'/'+info.total;
 $('local-details').textContent=info.engine+' · '+info.registered+' vistas · '+info.points+' puntos'+(info.matches?' · '+info.matches+' coincidencias':'');
}
$('local-run').onclick=guard(async()=>{
 if(locked())return;
 const selected=$('local-clip').value, chosen=selected==='all'?clips:clips.filter(c=>c.id===selected);
 if(!chosen.length)throw Error('Selecciona un video.');if(chosen.length>1&&chosen.some(c=>c.metadata?.source==='synthetic-diagnostic'))throw Error('Selecciona el video de diagnóstico individualmente. No mezcles escenas reales y sintéticas.');
 if(localModel&&!confirm('¿Reconstruir de nuevo? El modelo anterior se conserva hasta obtener uno nuevo.'))return;
 const fov=Number($('fov').value),start=Number($('segment-start').value);if(fov<45||fov>105||!Number.isFinite(fov)||start<0||!Number.isFinite(start))throw Error('Revisa el campo visual y el inicio del segmento.');
 closeCamera();busy=true;cameraButtons();$('local-run').disabled=true;$('export').disabled=true;$('local-cancel').hidden=false;localAbort=new AbortController();$('local-progress').hidden=false;$('local-bar').style.width='1%';$('local-state').textContent='Preparando procesamiento local…';$('local-details').textContent='Mantén la PWA abierta. Si el teléfono se calienta, cancela y usa calidad rápida.';
 try{
  const result=await runLocal(chosen,{preset:$('quality').value,gpu:$('prefer-gpu').checked,fov,start,signal:localAbort.signal,progress:localProgress});
  const m={projectId:project.id,synthetic:chosen.some(c=>c.metadata?.source==='synthetic-diagnostic'),blob:new Blob([result.ply],{type:'application/octet-stream'}),cameras:result.cameras,stats:result.stats,ranges:result.ranges,created:Date.now()};
  try{await store.putModel(db,m);}catch(e){download(m.blob,'spacewalk-local.ply');throw Error('Reconstrucción obtenida pero no se pudo guardar. Se ha solicitado la descarga PLY.');}
  localModel=m;$('local-bar').style.width='100%';$('local-state').textContent='Reconstrucción local finalizada';$('local-details').textContent=result.stats.registered+' vistas registradas de '+result.stats.frames+'; '+result.stats.rejected+' no registradas. Revisa la escena antes de usarla.';notice('Modelo local generado. Comprueba el recorrido.');showLocalModel();
 }catch(e){$('local-state').textContent=e.name==='AbortError'?'Reconstrucción cancelada':'No se pudo completar la reconstrucción';$('local-details').textContent=e.name==='AbortError'?'Se conservaron videos y modelos previos.':e.message;notice($('local-state').textContent);}
 finally{localAbort=null;busy=false;cameraButtons();$('local-cancel').hidden=true;await renderProject();}
});
$('local-cancel').onclick=()=>localAbort?.abort();
$('local-view').onclick=guard(async()=>{if(locked()||!localModel)return;await openModel(localModel.blob.arrayBuffer(),localModel.synthetic?'Diagnóstico sintético':project.name,false,localModel.cameras,true);});
$('local-download').onclick=guard(()=>{if(localModel)download(localModel.blob,'spacewalk-'+project.id+'.ply');});
$('local-report').onclick=guard(()=>{if(localModel){const {blob,...report}=localModel;download(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}),'spacewalk-'+project.id+'-reconstruction.json');}});
$('local-delete').onclick=guard(async()=>{if(locked())return;if(confirm('¿Eliminar el modelo local? Se conservarán los videos.')){await store.deleteModel(db,project.id);localModel=null;showLocalModel();}});
$('gpu-test').onclick=guard(async()=>{if(!navigator.gpu){$('gpu-state').textContent='WebGPU no está expuesto por este navegador. CPU disponible.';return;}try{const a=await navigator.gpu.requestAdapter({powerPreference:'high-performance'});if(!a)throw Error('No se pudo acceder al adaptador.');const d=await a.requestDevice();d.destroy();$('gpu-state').textContent='Adaptador WebGPU disponible. El motor verificará la ejecución del shader al procesar.';}catch(e){$('gpu-state').textContent='WebGPU no disponible: '+e.message+'; CPU disponible.';}});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&localAbort)localAbort.abort();});
let lastModel=null;
async function openModel(dataPromise,name,demo,cameras=[],isLocal=false){
 await openTab('viewer');const gen=++viewGeneration;
 $('viewer-title').textContent=name;$('model-info').textContent='Cargando modelo…';$('viewer-placeholder').hidden=false;$('walk-controls').hidden=true;
 try{const data=await dataPromise;if(!renderer)renderer=new Renderer($('canvas'));if(gen!==viewGeneration)return;const model=parsePLY(data);renderer.load(model,demo);trajectory=cameras;poseIndex=0;renderer.setTrajectory(trajectory);updateTrajectory();lastModel=name;$('viewer-placeholder').hidden=true;$('walk-controls').hidden=false;$('model-info').textContent=(demo?'Escena sintética · ':isLocal?'Fotogrametría dispersa · ':'Modelo PLY · ')+model.count.toLocaleString()+' / '+model.total.toLocaleString()+(isLocal?' puntos representados como splats':' gaussianas');}
 catch(e){$('model-info').textContent='No se pudo abrir el modelo';$('viewer-placeholder').hidden=false;throw e;}
}
async function demo(){await openModel(fetch('./demo.ply').then(r=>{if(!r.ok)throw Error('Demo no disponible');return r.arrayBuffer();}),'Sala de demostración',true);}
$('open-demo').onclick=$('viewer-demo').onclick=guard(demo);
$('ply-file').onchange=guard(async()=>{const f=$('ply-file').files[0];$('ply-file').value='';if(f){if(f.size>250*1024*1024)throw Error('PLY demasiado grande para este visor móvil (250 MB).');await openModel(f.arrayBuffer(),f.name,false);}});
function updateTrajectory(){ $('trajectory-control').hidden=trajectory.length<2;$('trajectory-label').textContent='Vista capturada '+(poseIndex+1)+' / '+trajectory.length;$('pose-prev').disabled=poseIndex<=0;$('pose-next').disabled=poseIndex>=trajectory.length-1;}
$('pose-prev').onclick=()=>{if(poseIndex>0){renderer.goToPose(trajectory[--poseIndex]);updateTrajectory();}};
$('pose-next').onclick=()=>{if(poseIndex<trajectory.length-1){renderer.goToPose(trajectory[++poseIndex]);updateTrajectory();}};
$('reset-view').onclick=()=>{renderer?.reset();poseIndex=0;updateTrajectory();};$('walk-speed').oninput=e=>{if(renderer)renderer.speed=Number(e.target.value);};
for(const b of document.querySelectorAll('[data-key]')){b.onpointerdown=e=>{e.preventDefault();b.setPointerCapture(e.pointerId);renderer?.keys.add(b.dataset.key);};for(const ev of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(ev,()=>renderer?.keys.delete(b.dataset.key));}
$('persist').onclick=guard(async()=>{if(!navigator.storage?.persist)throw Error('El navegador no permite solicitar persistencia. Exporta tus videos.');notice(await navigator.storage.persist()?'Almacenamiento persistente concedido.':'No se concedió persistencia. Exporta tus videos.');});
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;$('install').hidden=false;});
$('install').onclick=guard(async()=>{if(installPrompt){await installPrompt.prompt();await installPrompt.userChoice;installPrompt=null;$('install').hidden=true;}});
function online(){$('connection').textContent=navigator.onLine?'En este dispositivo':'Sin conexión';}
window.addEventListener('online',online);window.addEventListener('offline',online);online();
if('serviceWorker' in navigator&&isSecureContext)navigator.serviceWorker.register('./service-worker.js').catch(()=>notice('No se pudo habilitar la caché sin conexión.'));
try{db=await store.openStore();await renderProjects();document.getElementById('boot-status').textContent='Versión 0.3.1 · Lista';document.getElementById('boot-status').className='boot-ready';}catch(e){const status=document.getElementById('boot-status');status.textContent='Almacenamiento local no disponible: '+(e.message||'verifica permisos y cierra otras pestañas.');status.className='boot-error';notice(status.textContent);}
cameraButtons();drawGuide();
