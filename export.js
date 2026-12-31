// Isotropic color surfels initialized from triangulated points, PLY compatible with the existing viewer.
// No radiance-field training or surface completion is performed.
export function encodePLY(points){
 const fields='x y z f_dc_0 f_dc_1 f_dc_2 opacity scale_0 scale_1 scale_2 rot_0 rot_1 rot_2 rot_3'.split(' ');
 const h=new TextEncoder().encode('ply\nformat binary_little_endian 1.0\ncomment SpaceWalk sparse photogrammetry untrained surfels\nelement vertex '+points.length+'\n'+fields.map(k=>'property float '+k+'\n').join('')+'end_header\n');
 const raw=new ArrayBuffer(h.length+points.length*56);new Uint8Array(raw).set(h);const data=new DataView(raw);let offset=h.length;
 for(const p of points){const s=Math.log(Math.max(.001,p.radius)),values=[...p.xyz,...p.color.map(c=>(c-.5)/.28209479177387814),2.2,s,s,s,1,0,0,0];for(const x of values){data.setFloat32(offset,x,true);offset+=4;}}
 return raw;
}
