import {random} from './math.js';
const rng=random(8871),pattern=Array.from({length:256},()=>Array.from({length:4},()=>Math.floor(rng()*19)-9));
export function extractFeatures(rgba,w,h,max=1000){
 const gray=new Float32Array(w*h);for(let i=0;i<gray.length;i++)gray[i]=rgba[i*4]*.299+rgba[i*4+1]*.587+rgba[i*4+2]*.114;
 const stride=w+1,size=(w+1)*(h+1),ix=new Float32Array(size),iy=new Float32Array(size),ixy=new Float32Array(size);
 for(let y=1;y<h-1;y++){let a=0,b=0,c=0;for(let x=1;x<w-1;x++){const i=y*w+x,dx=(gray[i+1]-gray[i-1])*.5,dy=(gray[i+w]-gray[i-w])*.5;a+=dx*dx;b+=dy*dy;c+=dx*dy;const pos=(y+1)*stride+x+1;ix[pos]=ix[pos-stride]+a;iy[pos]=iy[pos-stride]+b;ixy[pos]=ixy[pos-stride]+c;}}
 const sum=(arr,x,y)=>arr[(y+3)*stride+x+3]-arr[(y-2)*stride+x+3]-arr[(y+3)*stride+x-2]+arr[(y-2)*stride+x-2];
 const scores=new Float32Array(w*h);let maxScore=0,sharpness=0;
 for(let y=12;y<h-12;y++)for(let x=12;x<w-12;x++){const a=sum(ix,x,y),b=sum(iy,x,y),c=sum(ixy,x,y),s=.5*(a+b-Math.sqrt((a-b)**2+4*c*c));scores[y*w+x]=s;maxScore=Math.max(maxScore,s);sharpness+=Math.abs(4*gray[y*w+x]-gray[y*w+x-1]-gray[y*w+x+1]-gray[(y-1)*w+x]-gray[(y+1)*w+x]);}
 const candidates=[],limit=Math.max(80,maxScore*.006);
 // Local maxima then spatial suppression. Preserve features in multiple parts of the frame.
 for(let y=13;y<h-13;y++)for(let x=13;x<w-13;x++){const s=scores[y*w+x];if(s<limit)continue;let local=true;for(let dy=-2;dy<=2&&local;dy++)for(let dx=-2;dx<=2;dx++){if(scores[(y+dy)*w+x+dx]>s){local=false;break;}}if(local)candidates.push({x,y,s});}
 candidates.sort((a,b)=>b.s-a.s);const cell=6,gw=Math.ceil(w/cell),gh=Math.ceil(h/cell),occupied=new Uint8Array(gw*gh),points=[],desc=[];
 // 3x3 blur for stable binary intensity comparisons.
 const sm=new Float32Array(gray.length);for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){let v=0;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)v+=gray[(y+dy)*w+x+dx];sm[y*w+x]=v/9;}
 for(const p of candidates){const gx=Math.floor(p.x/cell),gy=Math.floor(p.y/cell),idx=gy*gw+gx;if(occupied[idx])continue;occupied[idx]=1;
  // Unrotated BRIEF deliberately assumes small inter-frame camera roll / view changes.
  const d=new Uint32Array(8);for(let j=0;j<256;j++){const [a,b,c,e]=pattern[j];if(sm[(p.y+b)*w+p.x+a]<sm[(p.y+e)*w+p.x+c])d[j>>>5]|=1<<(j&31);}
  const rgb=(p.y*w+p.x)*4;points.push({x:p.x,y:p.y,color:[rgba[rgb]/255,rgba[rgb+1]/255,rgba[rgb+2]/255]});desc.push(...d);if(points.length>=max)break;
 }
 return {points,desc:Uint32Array.from(desc),width:w,height:h,sharpness:sharpness/Math.max(1,(w-24)*(h-24))};
}
export function popcount(x){x=x-((x>>>1)&0x55555555);x=(x&0x33333333)+((x>>>2)&0x33333333);return (((x+(x>>>4))&0x0f0f0f0f)*0x01010101)>>>24;}
export function nearestCPU(a,b){
 const ac=a.length/8,bc=b.length/8,out=new Uint32Array(ac*3);
 for(let i=0;i<ac;i++){let first=257,second=257,index=0;for(let j=0;j<bc;j++){let d=0;for(let k=0;k<8;k++)d+=popcount(a[i*8+k]^b[j*8+k]);if(d<first){second=first;first=d;index=j;}else if(d<second)second=d;}out.set([index,first,second],i*3);}
 return out;
}
export function crossMatches(a,b,forward,backward,fov=68){
 const focal=(Math.max(a.width,a.height)/2)/Math.tan(fov*Math.PI/360),focalB=(Math.max(b.width,b.height)/2)/Math.tan(fov*Math.PI/360),out=[];
 for(let i=0;i<a.points.length;i++){const j=forward[i*3],d=forward[i*3+1],second=forward[i*3+2];if(j>=b.points.length||d>75||d>=second*.82||backward[j*3]!==i)continue;const p=a.points[i],q=b.points[j];if(Math.abs(p.x/a.width-q.x/b.width)>.48||Math.abs(p.y/a.height-q.y/b.height)>.48)continue;
  out.push({i,j,a:[(p.x-a.width/2)/focal,(p.y-a.height/2)/focal],b:[(q.x-b.width/2)/focalB,(q.y-b.height/2)/focalB],color:p.color});}
 return out;
}
