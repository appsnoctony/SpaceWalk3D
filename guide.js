// Directional guidance only. It is not positional tracking or a surface coverage estimate.
export const wrap = x => ((x%360)+360)%360;
export class CaptureGuide {
 constructor(){this.reset();}
 reset(){this.hits=Array(24).fill(0);this.current=12;this.last=null;this.fast=false;this.manual=false;this.manualUsed=false;}
 get complete(){return this.hits.filter(n=>n>=4).length;}
 get percent(){return Math.round(this.complete/24*100);}
 sample(alpha,beta,time,recording){
  if(!Number.isFinite(alpha)||!Number.isFinite(beta)||!Number.isFinite(time))return false;
  this.manual=false;
  const pitch=beta-90;
  const col=Math.floor(wrap(alpha)/45), row=pitch>20?0:pitch< -20?2:1;
  this.current=row*8+col;
  if(this.last&&time-this.last.time<110)return true;
  const previous=this.last,dt=previous?(time-previous.time)/1000:0;
  this.fast=!!previous&&dt>0&&dt<2&&Math.hypot(wrap(alpha-previous.alpha+180)-180,beta-previous.beta)/dt>45;
  if(recording&&!this.fast)this.hits[this.current]=Math.min(4,this.hits[this.current]+1);
  this.last={alpha,beta,time};return true;
 }
 mark(recording){if(!recording)return false;this.manual=true;this.manualUsed=true;const i=this.hits.findIndex(x=>x<4);if(i<0)return false;this.hits[i]=4;this.current=i;return true;}
 message(recording){if(!recording)return 'Inicia la grabación para registrar direcciones';if(this.fast)return '⚠ Reduce la velocidad del giro';if(this.complete===24)return '✓ Direcciones completas. Camina a otro punto y continúa.';
  if(this.manual)return 'Encuadra una zona diferente y marca manualmente';
  if(this.hits[this.current]<4)return 'Mantén esta dirección estable';
  const target=this.hits.findIndex(n=>n<4);if(Math.floor(target/8)<Math.floor(this.current/8))return '↑ Inclina hacia arriba';
  if(Math.floor(target/8)>Math.floor(this.current/8))return '↓ Inclina hacia abajo';
  const diff=(target%8-this.current%8+8)%8;return diff<=4?'↻ Gira lentamente hacia la siguiente dirección':'↺ Gira lentamente en sentido contrario';
 }
}
export function chooseMime(MediaRecorderClass){
 return ['video/mp4;codecs=avc1.42001E','video/webm;codecs=vp8','video/mp4','video/webm'].find(t=>MediaRecorderClass.isTypeSupported?.(t))||'';
}
export function videoExtension(type){return type?.includes('mp4')?'mp4':type?.includes('quicktime')?'mov':'webm';}
