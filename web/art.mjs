// Each advance performs at most eight rows, or 4096 seed/grain samples.
// Keep traversal and random draws identical across every pause and resume.
export function* clouds(canvas,veil) {
  const ctx=canvas.getContext('2d',{alpha:false}), w=canvas.width=960,h=canvas.height=620;
  const pixels=ctx.createImageData(w,h), data=pixels.data;
  let seed=812097; const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const a=new Float32Array(65536);
  for(let i=0;i<a.length;i++){
    a[i]=rand()-.5;
    if((i+1)%4096===0) yield;
  }
  const mix=(a,b,t)=>a+(b-a)*t, smooth=t=>t*t*(3-2*t);
  function n(x,y){
    let u=Math.floor(x),v=Math.floor(y),i=(u+v*389)&65535;
    let dx=smooth(x-u),dy=smooth(y-v);
    return mix(mix(a[i],a[i+1&65535],dx),mix(a[i+389&65535],a[i+390&65535],dx),dy);
  }
  function fb(x,y){
    let sum=0,b=1;
    for(let i=0;i<6;i++) {
      sum+=b*n(x,y);
      let q=x*1.72+y*1.22;
      y=y*1.72-x*1.22;
      x=q; b*=.53;
    }
    return sum
  }
  const tones=[[255,255,255],[255,253,246],[255,245,226],[255,229,202],[255,208,175],[255,174,132],[255,134,74],[255,100,23],[255,78,6],[246,62,0]];
  const overlay=veil.getContext('2d');
  veil.width=w;veil.height=h;
  const wisps=overlay.createImageData(w,h), mist=wisps.data;
  let k=0;
  for(let j=0;j<h;j++){
    for(let i=0;i<w;i++){
      const u=i/w,v=j/h,x=u-.5,y=v-.395;
      const r=fb(2.35*u+1.9,2.4*v+5.4), warp=fb(2.8*u-.5*r+4.4,1.9*v+.5*r+9.1);
      const streak=y+.52*x-.36*Math.pow(x*2,2)+.18*warp+.07*r;
      const whorl=fb(3.1*u+warp*.9+9,streak*6+r*.45+2);
      const shine=Math.exp(-((x+.05)*(x+.05)*5+(y+.13)*(y+.13)*5));
      const roll=Math.sin(streak*6.2+warp*1.4);
      let val=3.0+Math.abs(x)*5.5+1.5*y-2.65*shine+1.62*roll+1.18*r+1.08*warp
        +whorl*(1.12-.87*shine)+1.85*Math.exp(-((u-.04)**2*28+(v-.75)**2*7))
        +3.5*Math.exp(-((u-.96)**2*17+(v-.25)**2*6))
        -2.05*Math.exp(-((u-.7)**2*9+(v-.8)**2*12))+.8*Math.cos(x*7+y*5);
      val=Math.max(0,Math.min(8.99,val*.975-.12));
      mist[k]=255;mist[k+1]=253;mist[k+2]=248;
      mist[k+3]=Math.min(125,Math.max(0,(whorl*.95+warp*.45+.32)*103));
      let p=val|0, noise=(rand()+rand()-1)*(3+val*.38);
      for(let l=0;l<3;l++) data[k++]=mix(tones[p][l],tones[p+1][l],val-p)+noise;
      data[k++]=255;
    }
    if((j+1)%8===0) yield;
  }
  yield;
  // A fixed film grain keeps the mist from looking like a moving background image.
  const tile=document.createElement('canvas');
  tile.width=tile.height=160;
  const gc=tile.getContext('2d'),g=gc.createImageData(160,160);
  for(let i=0;i<g.data.length;i+=4){
    const c=rand()<.5?255:0;
    g.data[i]=g.data[i+1]=g.data[i+2]=c;g.data[i+3]=rand()*6.5;
    if((i+4)%16384===0) yield;
  }
  gc.putImageData(g,0,0);
  const grain='url('+tile.toDataURL()+')';
  ctx.putImageData(pixels,0,0);
  overlay.putImageData(wisps,0,0);
  document.documentElement.style.setProperty('--grain',grain);
}
