import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parsePLY} from '../docs/ply.js';
const names='x y z f_dc_0 f_dc_1 f_dc_2 opacity scale_0 scale_1 scale_2 rot_0 rot_1 rot_2 rot_3'.split(' ');
const header=(type,count)=>'ply\nformat '+type+' 1.0\nelement vertex '+count+'\n'+names.map(k=>'property float '+k+'\n').join('')+'end_header\n';
const values=[1,2,3,0,0,0,0,0,0,0,1,0,0,0];
test('ASCII standard gaussian parsed',()=>{const m=parsePLY(new TextEncoder().encode(header('ascii',1)+values.join(' ')+'\n').buffer);assert.equal(m.count,1);assert.deepEqual([...m.data],[1,2,3,1,1,1,0,0,0,1,.5,.5,.5,.5]);});
test('binary little endian and sampling',()=>{const h=new TextEncoder().encode(header('binary_little_endian',2));const b=new Uint8Array(h.length+112);b.set(h);const d=new DataView(b.buffer);for(let i=0;i<28;i++)d.setFloat32(h.length+4*i,values[i%14],true);const m=parsePLY(b.buffer,1);assert.equal(m.total,2);assert.equal(m.count,1);assert.equal(m.data[2],3);});
test('invalid/truncated PLY rejected',()=>{assert.throws(()=>parsePLY(new TextEncoder().encode('bad').buffer));assert.throws(()=>parsePLY(new TextEncoder().encode(header('binary_little_endian',1)).buffer));});
