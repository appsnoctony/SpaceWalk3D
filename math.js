// Tiny deterministic linear algebra for calibrated two-view geometry. Row-major matrices.
export const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
export const add=(a,b)=>a.map((x,i)=>x+b[i]);
export const sub=(a,b)=>a.map((x,i)=>x-b[i]);
export const mul=(a,s)=>a.map(x=>x*s);
export const norm=a=>Math.hypot(...a);
export const unit=a=>mul(a,1/(norm(a)||1));
export const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export const eye=()=>[1,0,0,0,1,0,0,0,1];
export const transpose=a=>[a[0],a[3],a[6],a[1],a[4],a[7],a[2],a[5],a[8]];
export const mv=(a,v)=>[a[0]*v[0]+a[1]*v[1]+a[2]*v[2],a[3]*v[0]+a[4]*v[1]+a[5]*v[2],a[6]*v[0]+a[7]*v[1]+a[8]*v[2]];
export const mm=(a,b)=>{const out=[];for(let r=0;r<3;r++)for(let c=0;c<3;c++)out.push(a[r*3]*b[c]+a[r*3+1]*b[c+3]+a[r*3+2]*b[c+6]);return out;};
export const det=a=>a[0]*(a[4]*a[8]-a[5]*a[7])-a[1]*(a[3]*a[8]-a[5]*a[6])+a[2]*(a[3]*a[7]-a[4]*a[6]);
export const columns=(a,b,c)=>[a[0],b[0],c[0],a[1],b[1],c[1],a[2],b[2],c[2]];
export const quantile=(a,q=.5)=>{if(!a.length)return NaN;const b=[...a].sort((x,y)=>x-y);return b[Math.min(b.length-1,Math.floor(q*(b.length-1)))];};
export const median=a=>quantile(a,.5);
// Jacobi eigenvectors of a real symmetric matrix. Values/vectors sorted small to large.
export function eigSym(input,n){
 const a=Float64Array.from(input),v=new Float64Array(n*n);for(let i=0;i<n;i++)v[i*n+i]=1;
 for(let iter=0;iter<n*n*16;iter++){
  let p=0,q=1,big=0;for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){const x=Math.abs(a[i*n+j]);if(x>big){big=x;p=i;q=j;}}
  if(big<1e-11)break;
  const app=a[p*n+p],aqq=a[q*n+q],apq=a[p*n+q],phi=.5*Math.atan2(2*apq,aqq-app),c=Math.cos(phi),s=Math.sin(phi);
  for(let k=0;k<n;k++){if(k===p||k===q)continue;const x=a[k*n+p],y=a[k*n+q];const xp=c*x-s*y,yp=s*x+c*y;a[k*n+p]=a[p*n+k]=xp;a[k*n+q]=a[q*n+k]=yp;}
  a[p*n+p]=c*c*app-2*s*c*apq+s*s*aqq;a[q*n+q]=s*s*app+2*s*c*apq+c*c*aqq;a[p*n+q]=a[q*n+p]=0;
  for(let k=0;k<n;k++){const x=v[k*n+p],y=v[k*n+q];v[k*n+p]=c*x-s*y;v[k*n+q]=s*x+c*y;}
 }
 return Array.from({length:n},(_,i)=>({value:a[i*n+i],vector:Array.from({length:n},(_,k)=>v[k*n+i])})).sort((x,y)=>x.value-y.value);
}
export function random(seed=1){let s=seed>>>0;return()=>{s^=s<<13;s^=s>>>17;s^=s<<5;return(s>>>0)/4294967296;};}
