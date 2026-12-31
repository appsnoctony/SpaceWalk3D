import {nearestCPU} from './features.js';
const shader=`
@group(0) @binding(0) var<storage,read> A:array<u32>;
@group(0) @binding(1) var<storage,read> B:array<u32>;
@group(0) @binding(2) var<storage,read_write> O:array<u32>;
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id:vec3<u32>){
 let i=id.x; let N=arrayLength(&A)/8u;let M=arrayLength(&B)/8u;
 if(i>=N){return;}var first=257u;var second=257u;var idx=0u;
 for(var j=0u;j<M;j++){var d=0u;for(var k=0u;k<8u;k++){d+=countOneBits(A[i*8u+k]^B[j*8u+k]);}
 if(d<first){second=first;first=d;idx=j;}else if(d<second){second=d;}}
 O[i*3u]=idx;O[i*3u+1u]=first;O[i*3u+2u]=second;
}`;
export class Matcher{
 constructor(device,pipeline){this.device=device;this.pipeline=pipeline;this.mode=device?'WebGPU':'CPU';this.usedGPU=false;}
 static async create(wantGPU=true){
  if(wantGPU&&globalThis.navigator?.gpu){try{
    const adapter=await navigator.gpu.requestAdapter({powerPreference:'high-performance'});if(!adapter)throw Error('No GPU adapter');
    const d=await adapter.requestDevice(),module=d.createShaderModule({code:shader});const pipeline=await d.createComputePipelineAsync({layout:'auto',compute:{module,entryPoint:'main'}});return new Matcher(d,pipeline);
  }catch{}}
  return new Matcher(null,null);
 }
 async nearest(a,b){
  if(!a.length||!b.length)return nearestCPU(a,b);
  if(this.device){const d=this.device,buffers=[];try{
   const make=(size,usage)=>{const buf=d.createBuffer({size,usage});buffers.push(buf);return buf;};
   const usage=GPUBufferUsage,aa=make(a.byteLength,usage.STORAGE|usage.COPY_DST),bb=make(b.byteLength,usage.STORAGE|usage.COPY_DST),size=a.length/8*12,o=make(size,usage.STORAGE|usage.COPY_SRC),r=make(size,usage.COPY_DST|usage.MAP_READ);
   d.queue.writeBuffer(aa,0,a);d.queue.writeBuffer(bb,0,b);
   const group=d.createBindGroup({layout:this.pipeline.getBindGroupLayout(0),entries:[aa,bb,o].map((buffer,binding)=>({binding,resource:{buffer}}))});
   const encoder=d.createCommandEncoder(),pass=encoder.beginComputePass();pass.setPipeline(this.pipeline);pass.setBindGroup(0,group);pass.dispatchWorkgroups(Math.ceil((a.length/8)/64));pass.end();encoder.copyBufferToBuffer(o,0,r,0,size);d.queue.submit([encoder.finish()]);
   await r.mapAsync(GPUMapMode.READ);const result=new Uint32Array(r.getMappedRange().slice(0));r.unmap();this.usedGPU=true;return result;
  }catch{this.device?.destroy();this.device=null;this.mode='CPU (respaldo)';}finally{for(const b of buffers)b.destroy();}}
  return nearestCPU(a,b);
 }
 close(){this.device?.destroy();this.device=null;}
}
