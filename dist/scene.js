// A small perspective renderer for articulated, flat-shaded paper meshes.
const canvas=document.querySelector('#flight'), c=canvas.getContext('2d')
const land=document.querySelector('#landscape'), g=land.getContext('2d')
const reduced=matchMedia('(prefers-reduced-motion:reduce)')
const motion=document.querySelector('#motion')
const clamp=(x,m=0,M=1)=>Math.max(m,Math.min(x,M))
let seed=34
const rand=()=> (seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296
const texture=document.createElement('canvas')
texture.width=texture.height=256
const tx=texture.getContext('2d'), grain=tx.createImageData(256,256)
for(let i=0;i<grain.data.length;i+=4){
  let v=255*rand()
  grain.data.set([v,v,v,255],i)
}
tx.putImageData(grain,0,0)
document.querySelector('#grain').style.backgroundImage='url('+texture.toDataURL()+')'
const pattern=c.createPattern(texture,'repeat')
function terrain(w){
  seed=373
  const ratio=Math.min(devicePixelRatio||1,2)
  land.width=w*ratio;land.height=780*ratio;g.scale(ratio,ratio)
  // Receding ridgelines, with a band of white mist at the foot of each one.
  const layers=[
  [223,257,320,359,387,370,339,322,301,250,264,202,186,143,177,115,150],
  [258,302,345,420,440,446,420,353,315,286,296,264,215,236,178,223,186],
  [291,316,375,424,495,478,443,381,363,336,311,260,301,244,268,252,209],
  [312,365,409,484,505,488,470,445,413,380,394,380,324,287,324,289,258],
  [372,407,509,590,605,570,550,535,529,500,470,444,414,385,381,340,319],
  [405,480,563,674,690,678,648,634,603,556,571,549,515,492,457,421,389],
  [491,564,641,700,720,750,775,708,696,660,649,608,595,553,532,484,439]]
  const colors=['#e7dfd2','#dfd9cf','#d2cfc6','#c0c2bc','#acb5b0','#92a1a1','#6d8687']
  function tree(x,y,h){
    g.beginPath();g.moveTo(x,y-h)
    for(let s of [-1,1]){
      for(let j=1;j<12;j++){
        const l=h*j*.017*(.36+.65*rand())
        g.lineTo(x+s*l,y-h+j*h/11);g.lineTo(x+s*l*.27,y-h+(j-.62)*h/11)
      }
      g.lineTo(x,y+2);g.lineTo(x,y-h)
    }
    g.fill()
  }
  layers.forEach((ridge,k)=>{
    const profile=[]
    const noise=Array.from({length:9},(_,o)=>Array.from({length:2**(o+5)+2},rand))
    for(let x=0;x<=w+1;x++){
      const u=Math.min(.999999,x/w), i=Math.floor(u*16)
      let y=ridge[i]+(u*16-i)*(ridge[i+1]-ridge[i])
      noise.forEach((a,o)=>{
        const j=u*(a.length-2),m=Math.floor(j)
        y+=(a[m]*(1-j+m)+a[m+1]*(j-m)-.5)*36*Math.pow(.62,o)
      })
      profile.push(y)
    }
    g.fillStyle=colors[k];g.beginPath();g.moveTo(0,780)
    profile.forEach((y,x)=>g.lineTo(x,y))
    g.lineTo(w+1,780);g.closePath();g.fill()
    if(k>=2)for(let j=0;j<w*1.2;j++){
      let x=~~(w*rand())
      if(x<w*.18||x>w*.82) tree(x,profile[x]+3,3+Math.pow(k-1,2)*rand()**3*1.9)
    }
    for(let x=0;x<w;x+=2){
      const h=profile[x], f=g.createLinearGradient(0,h,0,h+90+k*11)
      f.addColorStop(0,'#faf9f411');f.addColorStop(.82,'#faf9f4ee');f.addColorStop(1,'#faf9f4')
      g.fillStyle=f;g.fillRect(x,h,2,780-h)
    }
  })
  const fog=g.createLinearGradient(0,0,w,0)
  ;[[0,.11],[.16,.74],[.34,.96],[.55,.67],[.75,.34],[1,.11]].forEach(([s,a])=>fog.addColorStop(s,'rgba(250,249,244,'+a+')'))
  g.fillStyle=fog;g.fillRect(0,0,w,780)
}
function crane(x,y,size,yaw,tilt,beat,pitch,opacity,mirror=false){
  c.save();c.translate(x,y);c.rotate(tilt);c.scale(mirror?-size:size,size);c.globalAlpha=opacity
  const sy=Math.sin(yaw),cy=Math.cos(yaw),sp=Math.sin(pitch),cp=Math.cos(pitch)
  function point(x,y,z){
    const X=x*cy+z*sy, Z=z*cy-x*sy, f=1050/(1050-Z*cp-y*sp)
    return [X*f,(y*cp-Z*sp)*f]
  }
  function wing(x,y,z,s){
    const flap=s*beat, h=y-17, d=z-s*24
    return point(x,17+Math.cos(flap)*h+Math.sin(flap)*d,s*24+Math.cos(flap)*d-Math.sin(flap)*h)
  }
  function face(a,b,d,light,dark,shade=0){
    c.beginPath();c.moveTo(...a);c.lineTo(...b);c.lineTo(...d);c.closePath()
    const f=c.createLinearGradient(a[0],a[1],d[0],d[1]);f.addColorStop(0,light);f.addColorStop(1,dark)
    c.fillStyle=f;c.fill();c.lineWidth=.55;c.strokeStyle=f;c.stroke()
    if(shade){c.fillStyle='rgba(90,10,3,'+shade+')';c.fill()}
    if(size>.44){
      c.save();c.globalAlpha*=.107;c.globalCompositeOperation='soft-light';c.fillStyle=pattern;c.fill();c.restore()
      c.save();c.globalAlpha*=.08;c.fillStyle=pattern;c.fill();c.restore()
    }
  }
  const breast=point(-70,32,0),base=point(-17,88,2),hip=point(81,23,0),ridge=point(4,-21,0),
    far=point(45,15,-29),near=point(49,14,28),p=point(-49,12,23),q=point(-49,12,-23)
  const back=wing(-86,-175,-139,-1),crease=wing(2,-38,-82,-1)
  face(back,q,crease,'#ff8542','#ed3912',.06-beat*.12)
  face(back,crease,far,'#ff6d2e','#c01e08',.14-beat*.12)
  face(q,far,crease,'#bb1e02','#e23806')
  face(breast,far,ridge,'#ff7841','#ffac6b')
  face(ridge,hip,far,'#f0571e','#d12705')
  const tail=point(222,-52,0),fold=point(87,6,8)
  face(tail,base,fold,'#fa6322','#ad1b02')
  face(tail,fold,near,'#ff9451','#ed3a0c')
  face(tail,hip,base,'#ff6c22','#c52507')
  const head=point(-151,-66,6),throat=point(-152,-42,9),beak=point(-214,-1,10),nape=point(-122,-60,4)
  face(head,breast,throat,'#fa4b0d','#c32607')
  face(head,nape,breast,'#ff9760','#ef430c')
  face(nape,p,breast,'#ff7b37','#c52308')
  face(beak,throat,head,'#ee400a','#ff6c25')
  face(beak,head,nape,'#ff692c','#ff8647')
  face(breast,base,hip,'#d62d09','#ee3e0c')
  face(p,breast,base,'#ff8840','#f44910')
  face(p,base,near,'#c72804','#ed3404')
  face(near,hip,base,'#d63706','#b51e03')
  const top=wing(105,-139,137,1),mid=wing(35,-15,78,1),outer=wing(69,-16,69,1)
  face(top,p,mid,'#ff8e4f','#ff5515',.05+beat*.18)
  face(top,mid,outer,'#ff7534','#ec3207',.07+beat*.18)
  face(p,base,mid,'#ff6924','#fe410b')
  face(mid,base,outer,'#ef3604','#c42702')
  face(outer,hip,base,'#ff6320','#d72b06')
  c.restore()
}
let w,h,time=0,prev=0,handle,paused=reduced.matches,mx=0,my=0,dx=0,dy=0,flying=0
try{paused=paused||localStorage.paperPaused==='true'}catch{}
function draw(){
  const t=time/1000, mobile=innerWidth<=560
  c.clearRect(0,0,w,h)
  dx+=(mx-dx)*.07;dy+=(my-dy)*.07
  const scale=Math.min(w/(mobile?666:825),h/316)
  const x=w*(mobile?.605:.525), y=h*(mobile?.462:.591)
  const breeze=Math.sin(t*1.48)
  if(!mobile){
    crane(.83*w,h*.302+5*Math.cos(t),scale*.208,-.22,-.16,.22*Math.cos(t*2+.75),.05,.84)
    crane(.931*w,h*.46+4*breeze,scale*.104,-.27,.24,.26*Math.sin(t*2.6),-.08,.72)
    crane(.216*w,h*.807+6*breeze,scale*.14,.26,-.19,.28*Math.sin(t*2.38),-.09,.69)
  } else crane(w*.2,h*.28,scale*.21,.24,-.08,.27*breeze,.09,.76)
  const jump=Math.sin(flying*Math.PI)
  crane(x+scale*(dx*9-15*jump), y+scale*(breeze*7+dy*6-18*jump),scale,
      .025+dx*.24+.051*Math.sin(.69*t),-.068+dx*.045+.04*breeze,
      .113*Math.sin(t*1.53)+dy*.09+jump*.33*Math.cos(flying*12),.02+dy*.15+.03*Math.cos(t*.96),1)
}
function animate(n){
  const delta=Math.min(50,n-prev)
  if(delta>23){prev=n;time+=delta;flying=Math.max(0,flying-delta/1500);draw()}
  handle=requestAnimationFrame(animate)
}
function update(){
  cancelAnimationFrame(handle)
  motion.textContent=paused?'Play animation':'Pause animation'
  if(!paused&&!document.hidden)handle=requestAnimationFrame(animate)
  else draw()
}
function resize(){
  w=canvas.clientWidth;h=canvas.clientHeight
  const d=Math.min(2,devicePixelRatio||1)
  canvas.width=w*d;canvas.height=h*d;c.scale(d,d)
  terrain(document.body.clientWidth);draw()
}
canvas.onpointermove=e=>{mx=clamp((e.offsetX/w-.52)*3.8,-1,1);my=clamp((e.offsetY/h-.56)*2,-1,1)}
canvas.onpointerleave=()=>mx=my=0
window.addEventListener('soar',()=>{flying=1})
canvas.onclick=()=>flying=1
motion.onclick=()=>{paused=!paused;try{localStorage.paperPaused=paused}catch{}update()}
reduced.onchange=()=>{paused=reduced.matches;update()}
document.addEventListener('visibilitychange',update)
new ResizeObserver(resize).observe(canvas)
resize();update()
