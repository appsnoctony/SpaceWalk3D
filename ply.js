// Standard binary little-endian or ASCII vertex-only Gaussian PLY.
// Exported SH coefficients beyond DC are ignored. Deterministic subsampling protects memory.
export const STRIDE=14, MAX_SPLATS=250000;
const types={float:[4,'getFloat32'],float32:[4,'getFloat32'],double:[8,'getFloat64'],float64:[8,'getFloat64'],uchar:[1,'getUint8'],uint8:[1,'getUint8'],char:[1,'getInt8'],int8:[1,'getInt8'],short:[2,'getInt16'],ushort:[2,'getUint16'],int:[4,'getInt32'],uint:[4,'getUint32'],int16:[2,'getInt16'],uint16:[2,'getUint16'],int32:[4,'getInt32'],uint32:[4,'getUint32']};
export function parsePLY(buffer, max=MAX_SPLATS){
  const bytes=new Uint8Array(buffer), prefix=new TextDecoder().decode(bytes.subarray(0,Math.min(bytes.length,65536)));
  const match=/end_header\r?\n/.exec(prefix);if(!match||!prefix.startsWith('ply'))throw Error('Encabezado PLY inválido');
  const start=match.index+match[0].length, lines=prefix.slice(0,match.index).split(/\r?\n/);
  let format='',count=0,element='',offset=0;const props=[];
  for(const line of lines){const p=line.trim().split(/\s+/);if(p[0]==='format')format=p[1];if(p[0]==='element'){element=p[1];if(element==='vertex')count=Number(p[2]);else if(count===0)throw Error('Los vértices deben ser el primer elemento');}
    if(p[0]==='property'&&element==='vertex'){if(!types[p[1]])throw Error('Propiedad PLY no compatible');props.push({name:p[2],type:p[1],offset});offset+=types[p[1]][0];}}
  if(!Number.isSafeInteger(count)||count<1||count>10000000)throw Error('Cantidad de vértices inválida');
  if(!['ascii','binary_little_endian'].includes(format))throw Error('Formato PLY no compatible');
  const names=new Set(props.map(p=>p.name));for(const n of ['x','y','z','opacity','scale_0','scale_1','scale_2','rot_0','rot_1','rot_2','rot_3'])if(!names.has(n))throw Error('No es un PLY Gaussian Splatting: falta '+n);
  const sh=['f_dc_0','f_dc_1','f_dc_2'].every(n=>names.has(n)), rgb=['red','green','blue'].every(n=>names.has(n));if(!sh&&!rgb)throw Error('Colores no compatibles');
  if(format!=='ascii'&&start+count*offset>bytes.length)throw Error('PLY truncado');
  const dv=new DataView(buffer), text=format==='ascii'?new TextDecoder().decode(bytes.subarray(start)).trim().split(/\r?\n/):null;
  if(text&&text.length<count)throw Error('PLY ASCII truncado');
  const step=Math.max(1,Math.ceil(count/max)), arr=new Float32Array(Math.ceil(count/step)*STRIDE);let j=0;
  for(let i=0;i<count;i+=step){const v={};const row=text?text[i].trim().split(/\s+/):null;
    props.forEach((p,k)=>v[p.name]=row?Number(row[k]):dv[types[p.type][1]](start+i*offset+p.offset,true));
    const scale=[0,1,2].map(k=>Math.exp(Math.max(-15,Math.min(5,v['scale_'+k]))));
    const q=[0,1,2,3].map(k=>v['rot_'+k]), norm=Math.hypot(...q)||1;
    const color=sh?[0,1,2].map(k=>Math.max(0,Math.min(1,.5+.28209479177387814*v['f_dc_'+k]))):['red','green','blue'].map(k=>v[k]/255);
    const a=[v.x,v.y,v.z,...scale,q[1]/norm,q[2]/norm,q[3]/norm,q[0]/norm,...color,1/(1+Math.exp(-v.opacity))];
    if(!a.every(Number.isFinite))continue;arr.set(a,j*STRIDE);j++;}
  if(!j)throw Error('Sin gaussianas válidas');
  return {data:arr.subarray(0,j*STRIDE),count:j,total:count};
}
