import {STRIDE} from './ply.js';
const VS=`#version 300 es
precision highp float;
layout(location=0) in vec3 center;
layout(location=1) in vec3 sigma;
layout(location=2) in vec4 quat;
layout(location=3) in vec4 color;
uniform vec3 eye, right, up, forward;
uniform vec2 viewport;
uniform float focal;
out vec2 uv;out vec4 rgba;
vec3 rotateQ(vec3 v){return v+2.0*cross(quat.xyz,cross(quat.xyz,v)+quat.w*v);}
vec2 deriv(vec3 axis,vec3 p){ vec3 a=vec3(dot(axis,right),dot(axis,up),dot(axis,forward));return focal*(a.xy*p.z-p.xy*a.z)/(p.z*p.z);}
void main(){
 vec3 delta=center-eye;vec3 p=vec3(dot(delta,right),dot(delta,up),dot(delta,forward));
 if(p.z<.015){gl_Position=vec4(2,2,2,1);uv=vec2(9);rgba=vec4(0);return;}
 vec2 a=deriv(rotateQ(vec3(sigma.x,0,0)),p),b=deriv(rotateQ(vec3(0,sigma.y,0)),p),c=deriv(rotateQ(vec3(0,0,sigma.z)),p);
 float xx=a.x*a.x+b.x*b.x+c.x*c.x+.36,yy=a.y*a.y+b.y*b.y+c.y*c.y+.36,xy=a.x*a.y+b.x*b.y+c.x*c.y;
 float l=sqrt(xx),m=xy/l,n=sqrt(max(.36,yy-m*m));
 vec2 corner=vec2((gl_VertexID==1||gl_VertexID==3)?1.:-1.,gl_VertexID>=2?1.:-1.)*3.;
 vec2 pos=focal*p.xy/p.z+vec2(l*corner.x,m*corner.x+n*corner.y);
 gl_Position=vec4(pos*2./viewport,0,1);uv=corner;rgba=color;
}`;
const FS=`#version 300 es
precision highp float;in vec2 uv;in vec4 rgba;out vec4 outColor;
void main(){float a=rgba.a*exp(-.5*dot(uv,uv));if(a<.008)discard;outColor=vec4(rgba.rgb,a);}`;
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export class Renderer{
 constructor(canvas){this.canvas=canvas;const gl=this.gl=canvas.getContext('webgl2',{alpha:false,antialias:false});if(!gl)throw Error('WebGL 2 no disponible');
  const shader=(type,src)=>{const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s;};
  this.program=gl.createProgram();gl.attachShader(this.program,shader(gl.VERTEX_SHADER,VS));gl.attachShader(this.program,shader(gl.FRAGMENT_SHADER,FS));gl.linkProgram(this.program);if(!gl.getProgramParameter(this.program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(this.program));
  gl.useProgram(this.program);this.u=Object.fromEntries(['eye','right','up','forward','viewport','focal'].map(n=>[n,gl.getUniformLocation(this.program,n)]));
  this.vao=gl.createVertexArray();gl.bindVertexArray(this.vao);this.buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer);
  for(const [i,n,o] of [[0,3,0],[1,3,3],[2,4,6],[3,4,10]]){gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,n,gl.FLOAT,false,STRIDE*4,o*4);gl.vertexAttribDivisor(i,1);}
  gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.disable(gl.DEPTH_TEST);gl.clearColor(.065,.095,.09,1);
  this.eye=[0,-2,1.55];this.yaw=Math.PI/2;this.pitch=0;this.keys=new Set();this.speed=1;this.lastSort=0;this.lastFrame=performance.now();
  canvas.addEventListener('pointerdown',e=>{canvas.setPointerCapture(e.pointerId);canvas.focus();this.drag=[e.clientX,e.clientY];});
  canvas.addEventListener('pointermove',e=>{if(!this.drag)return;this.transition=null;this.yaw-=(e.clientX-this.drag[0])*.006;this.pitch=Math.max(-1.45,Math.min(1.45,this.pitch+(e.clientY-this.drag[1])*.006));this.drag=[e.clientX,e.clientY];});
  for(const ev of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(ev,()=>this.drag=null);
  canvas.addEventListener('keydown',e=>{const k=e.key.toLowerCase();if('wasdqerf'.includes(k)&&k.length===1){e.preventDefault();this.keys.add(k);}});
  window.addEventListener('keyup',e=>this.keys.delete(e.key.toLowerCase()));window.addEventListener('blur',()=>this.keys.clear());canvas.addEventListener('blur',()=>this.keys.clear());
  requestAnimationFrame(t=>this.frame(t));
 }
 load(model,demo=false){this.data=model.data;this.count=model.count;this.indices=Array.from({length:this.count},(_,i)=>i);this.depth=new Float32Array(this.count);this.sorted=new Float32Array(this.data.length);
  let lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];for(let i=0;i<this.count;i++)for(let k=0;k<3;k++){const v=this.data[i*STRIDE+k];lo[k]=Math.min(lo[k],v);hi[k]=Math.max(hi[k],v);}
  const mid=lo.map((v,i)=>(v+hi[i])/2), span=Math.max(...hi.map((v,i)=>v-lo[i]),.1);
  this.home=demo?{eye:[0,-2.5,1.55],yaw:Math.PI/2,pitch:0,speed:1}:{eye:[mid[0],mid[1]-span*.35,mid[2]],yaw:Math.PI/2,pitch:0,speed:span*.16};
  this.reset();this.lastSort=-Infinity;this.lastDirection=null;
 }
 setTrajectory(cameras){this.cameras=cameras;this.transition=null;if(cameras.length){const p=cameras[0],f=p.forward;this.home={eye:[...p.eye],yaw:Math.atan2(f[1],f[0]),pitch:Math.max(-1.4,Math.min(1.4,Math.asin(Math.max(-1,Math.min(1,f[2]))))),speed:.45};this.reset();}}
 goToPose(p){const f=p.forward,yaw=Math.atan2(f[1],f[0]),pitch=Math.max(-1.4,Math.min(1.4,Math.asin(Math.max(-1,Math.min(1,f[2])))));this.transition={start:performance.now(),from:[...this.eye],to:p.eye,yaw:this.yaw,dyaw:((yaw-this.yaw+Math.PI*3)%(Math.PI*2))-Math.PI,pitch:this.pitch,dpitch:pitch-this.pitch};}
 reset(){this.transition=null;if(this.home){this.eye=[...this.home.eye];this.yaw=this.home.yaw;this.pitch=this.home.pitch;this.baseSpeed=this.home.speed;}}
 frame(t){requestAnimationFrame(x=>this.frame(x));const gl=this.gl, dt=Math.min(.05,(t-this.lastFrame)/1000);this.lastFrame=t;
  if(!this.canvas.clientWidth||!this.canvas.clientHeight)return;
  const dpr=Math.min(1.5,devicePixelRatio||1),w=Math.max(1,Math.round(this.canvas.clientWidth*dpr)),h=Math.max(1,Math.round(this.canvas.clientHeight*dpr));if(this.canvas.width!==w||this.canvas.height!==h){this.canvas.width=w;this.canvas.height=h;}gl.viewport(0,0,w,h);gl.clear(gl.COLOR_BUFFER_BIT);if(!this.data)return;
  if(this.transition){if(this.keys.size)this.transition=null;else{const q=this.transition,a=Math.min(1,(t-q.start)/900),s=a*a*(3-2*a);this.eye=q.from.map((x,i)=>x+(q.to[i]-x)*s);this.yaw=q.yaw+q.dyaw*s;this.pitch=q.pitch+q.dpitch*s;if(a===1)this.transition=null;}}
  const f=[Math.cos(this.yaw)*Math.cos(this.pitch),Math.sin(this.yaw)*Math.cos(this.pitch),Math.sin(this.pitch)],r=[Math.sin(this.yaw),-Math.cos(this.yaw),0],u=cross(r,f);
  const flat=[Math.cos(this.yaw),Math.sin(this.yaw),0],move=[0,0,0];for(const [k,v] of [['w',flat],['s',flat.map(x=>-x)],['d',r],['a',r.map(x=>-x)],['e',[0,0,1]],['q',[0,0,-1]]])if(this.keys.has(k))v.forEach((x,i)=>move[i]+=x);
  const len=Math.hypot(...move)||1;this.eye=this.eye.map((x,i)=>x+move[i]/len*dt*(this.baseSpeed||1)*this.speed);
  if(!this.lastDirection||(t-this.lastSort>130&&dot(f,this.lastDirection)<.99995)){
   for(let i=0;i<this.count;i++){const k=i*STRIDE;this.depth[i]=this.data[k]*f[0]+this.data[k+1]*f[1]+this.data[k+2]*f[2];}
   this.indices.sort((a,b)=>this.depth[b]-this.depth[a]);this.indices.forEach((i,j)=>this.sorted.set(this.data.subarray(i*STRIDE,(i+1)*STRIDE),j*STRIDE));
   gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer);gl.bufferData(gl.ARRAY_BUFFER,this.sorted,gl.DYNAMIC_DRAW);this.lastDirection=f;this.lastSort=t;
  }
  gl.useProgram(this.program);gl.bindVertexArray(this.vao);for(const [n,v] of [['eye',this.eye],['right',r],['up',u],['forward',f]])gl.uniform3fv(this.u[n],v);gl.uniform2f(this.u.viewport,w,h);gl.uniform1f(this.u.focal,h*.8);gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,this.count);
 }
}
