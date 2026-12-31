// Minimal ZIP32, store (no compression). CRC is calculated incrementally.
const table=Uint32Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=(n&1)?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
export async function crc32(blob){let crc=0xffffffff;const reader=blob.stream().getReader();try{while(true){const {value,done}=await reader.read();if(done)break;for(const b of value)crc=table[(crc^b)&255]^(crc>>>8);}}finally{reader.releaseLock();}return (crc^0xffffffff)>>>0;}
const enc=new TextEncoder();
function header(size){const a=new Uint8Array(size),v=new DataView(a.buffer);return {a,u16:(o,val)=>v.setUint16(o,val,true),u32:(o,val)=>v.setUint32(o,val,true)};}
export async function makeZip(entries){
 if(entries.length>65535)throw Error('Demasiados archivos');
 let offset=0,centralSize=0;const parts=[],central=[];
 for(const {name,blob} of entries){
  if(name.includes('..')||name.startsWith('/')||name.includes('\\'))throw Error('Nombre ZIP inválido');
  const n=enc.encode(name),size=blob.size,crc=await crc32(blob);if(size>0xffffffff||offset+size+30+n.length>0xffffffff)throw Error('ZIP demasiado grande');
  let h=header(30);h.u32(0,0x04034b50);h.u16(4,20);h.u16(6,0x800);h.u16(12,0x21);h.u32(14,crc);h.u32(18,size);h.u32(22,size);h.u16(26,n.length);parts.push(h.a,n,blob);
  h=header(46);h.u32(0,0x02014b50);h.u16(4,20);h.u16(6,20);h.u16(8,0x800);h.u16(14,0x21);h.u32(16,crc);h.u32(20,size);h.u32(24,size);h.u16(28,n.length);h.u32(42,offset);central.push(h.a,n);centralSize+=46+n.length;offset+=30+n.length+size;
 }
 const end=header(22);end.u32(0,0x06054b50);end.u16(8,entries.length);end.u16(10,entries.length);end.u32(12,centralSize);end.u32(16,offset);
 return new Blob([...parts,...central,end.a],{type:'application/zip'});
}
