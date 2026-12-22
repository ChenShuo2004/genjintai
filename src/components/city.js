import * as T from 'three';

export function mountCity(host,state){
  const canvas=host.querySelector('canvas');
  const gl=canvas.getContext('webgl2',{alpha:true,antialias:true});
  if(!gl) return;
  const renderer=new T.WebGLRenderer({canvas,context:gl,alpha:true,antialias:true});
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.7));
  const scene=new T.Scene(),cam=new T.OrthographicCamera(-8,8,5,-5,.1,100);
  const vec=(...v)=>new T.Vector3(...v);
  scene.add(new T.HemisphereLight(0xddeeff,0x27476c,1.55));
  const key=new T.DirectionalLight(0xb6ebff,2.6);
  key.position.set(-6,9,3);scene.add(key);
  const box=new T.BoxGeometry(),hex=new T.CylinderGeometry(1,1,1,6);
  const mats=new Map();
  function make(parent,geo,color,x,y,z,w,h,d,lit=false){
    const id=color+':'+lit;
    if(!mats.has(id))mats.set(id,lit?new T.MeshBasicMaterial({color}):new T.MeshStandardMaterial({color,roughness:.38,metalness:.18}));
    const m=new T.Mesh(geo,mats.get(id));m.position.set(x,y,z);m.scale.set(w,h,d);parent.add(m);return m;
  }
  const tex=document.createElement('canvas');tex.width=tex.height=128;
  const c=tex.getContext('2d'),g=c.createRadialGradient(64,64,0,64,64,64);
  g.addColorStop(0,'white');g.addColorStop(.2,'#ffffff66');g.addColorStop(1,'#ffffff00');
  c.fillStyle=g;c.fillRect(0,0,128,128);
  const map=new T.CanvasTexture(tex);
  function glow(parent,color,size){
    const s=new T.Sprite(new T.SpriteMaterial({map,color,blending:T.AdditiveBlending,depthWrite:false}));
    s.scale.setScalar(size);parent.add(s);return s;
  }
  const grid=new T.GridHelper(60,100,0x234477,0x234477);
  grid.material.transparent=true;grid.material.opacity=.34;grid.position.y=-.45;scene.add(grid);
  const colors=[0xff576f,0xffad47,0x47f4ee,0xa986ff,0x4caeff,0x43ffae,0xff8043,0xff70cb,0x64f6ff];
  const spots=[[-5.7,-4.6],[0,-4.6],[5.7,-4.6],[5.7,0],[5.7,4.6],[-5.7,0],[-5.7,4.6],[0,4.6],[0,0]];
  const labels=[...host.querySelectorAll('.district')];
  const blocks=[],dummy=new T.Object3D();
  function block(x,y,z,w,h,d,color){
    dummy.position.set(x,y,z);dummy.scale.set(w,h,d);dummy.updateMatrix();
    blocks.push([dummy.matrix.clone(),new T.Color(color)]);
  }
  let seed=23;
  const rand=()=> (seed=seed*16807%2147483647)/2147483647;
  const districts=spots.map(([x,z],i)=>{
    const root=new T.Group();root.position.set(x,0,z);scene.add(root);
    const color=colors[i];
    for(const [y,w,h,t,lit] of [[-.26,2.32,.32,0x101d38],[-.08,2.32,.045,color,true],[.02,2.26,.16,0x23395e],[.12,2.05,.04,0x0c1d39]]){
      make(root,hex,t,0,y,0,w,h,w,lit).rotation.y=Math.PI/6;
    }
    for(let k=0;k<18;k++){
      const a=k*Math.PI/9,rad=1.26+rand()*.42,bx=x+Math.cos(a)*rad,bz=z+Math.sin(a)*rad;
      const h=.16+rand()**2*.88,w=.17+rand()*.18;
      block(bx,.14+h/2,bz,w,h,w,0x294875);
      for(let row=.22;row<h+.12;row+=.15)block(bx,row,bz,w+.01,.023,w+.01,rand()>.58?color:0x5681ac);
    }
    // Permanent plinth plus eight independently animated storeys.
    for(let j=0;j<3;j++){
      const s=1.45-j*.11;
      make(root,box,0x233b63,0,.26+j*.25,0,s,.22,s).rotation.y=.55;
      make(root,box,color,0,.38+j*.25,0,s,.035,s,true).rotation.y=.55;
    }
    const floors=Array.from({length:8},(_,j)=>{
      const floor=new T.Group();root.add(floor);
      floor.position.y=.9+j*.235;floor.rotation.y=.55;
      const s=1.16-j*.045;
      make(floor,box,0x365588,0,.096,0,s,.19,s);
      make(floor,box,color,0,.21,0,s,.045,s,true);
      return floor;
    });
    if(i===8){
      for(let j=0;j<5;j++){
        const size=1.58-j*.15;
        make(root,box,0x1858ac,0,1+j*.22,0,size,.21,size).rotation.y=.55;
        make(root,box,j===4?0xffffff:color,0,1.1+j*.22,0,size,.04,size,true).rotation.y=.55;
      }
      floors.forEach(f=>f.position.y+=1.1);
    }
    const light=glow(root,color,i===8?3.5:2.6);
    const gem=make(root,new T.OctahedronGeometry(.23),color,0,2,0,1,1,1,true);
    const ring=make(root,new T.TorusGeometry(2.52,.024,6,80),color,0,.13,0,1,1,1,true);
    ring.rotation.x=Math.PI/2;
    return {root,floors,gem,light,ring,h:0};
  });
  const buildings=new T.InstancedMesh(box,new T.MeshBasicMaterial(),blocks.length);
  blocks.forEach(([matrix,color],i)=>{buildings.setMatrixAt(i,matrix);buildings.setColorAt(i,color)});
  scene.add(buildings);
  const paths=[];
  const perimeter=[0,1,2,3,4,7,6,5];
  for(const [index,i] of perimeter.entries())for(const j of [perimeter[(index+1)%perimeter.length],8]){
    const [x,z]=spots[i],[u,v]=spots[j];
    const line=new T.QuadraticBezierCurve3(vec(x,.52,z),vec((x+u)/2,2.3,(z+v)/2),vec(u,j===8?2.3:.52,v));
    make(scene,new T.TubeGeometry(line,32,.016,5,false),0x418ae2,0,0,0,1,1,1,true);
    const dot=make(scene,new T.SphereGeometry(.052,8,6),0xeeffff,0,0,0,1,1,1,true);
    glow(dot,0x58dfff,.72);paths.push({line,dot});
  }
  let w=1,h=1,frame,last=0,elapsed=0,visible=true,yaw=0,zoom=1,px=0,py=0;
  const target=vec(),point=vec();
  const resize=new ResizeObserver(()=>{
    w=host.clientWidth;h=host.clientHeight;renderer.setSize(w,h,false);
  });resize.observe(host);
  const observer=new IntersectionObserver(([entry])=>visible=entry.isIntersecting);observer.observe(host);
  function move(e){const r=host.getBoundingClientRect();px=(e.clientX-r.left)/w-.5;py=(e.clientY-r.top)/h-.5}
  function reset(){px=py=0}
  host.addEventListener('pointermove',move);host.addEventListener('pointerleave',reset);
  let previous='',lastTotal=0,pulse=0;
  function draw(now){
    frame=requestAnimationFrame(draw);
    const {focus,counts,paused}=state.current;
    const signature=[focus,...counts,paused,w,h].join();
    if(!visible||!w||!h||now-last<30||(paused&&signature===previous))return;
    previous=signature;
    const dt=Math.min(.08,(now-last)/1000);last=now;
    if(!paused)elapsed+=dt;
    const t=elapsed,k=paused?1:1-Math.exp(-dt*4);
    const [x,z]=spots[focus]||[0,0];
    target.lerp(point.set(x*.76,focus<0?1.35:1.4,z*.76),k);
    zoom+=((focus<0?1:1.74)-zoom)*k;
    yaw+=((paused?0:Math.sin(t*.4)*.045+px*.09)-yaw)*k;
    cam.position.set(Math.sin(yaw)*20,15+(paused?0:py*4),20*Math.cos(yaw)).add(target);
    cam.lookAt(target);
    cam.right=Math.max(9,6.8*w/h)/zoom;cam.left=-cam.right;
    cam.top=cam.right*h/w;cam.bottom=-cam.top;cam.updateProjectionMatrix();cam.updateMatrixWorld();
    if(counts[8]>lastTotal)pulse=1;
    lastTotal=counts[8];
    pulse=paused?0:Math.max(0,pulse-dt*.85);
    districts.forEach(({root,floors,gem,light,ring},i)=>{
      const district=districts[i],selected=focus===i;
      const height=i===8?0:Math.min(8,counts[i]);
      district.h+=(height-district.h)*k;
      floors.forEach((floor,j)=>{
        const f=T.MathUtils.clamp(district.h-j,0,1);
        floor.visible=f>.002;
        floor.scale.y=f;
        floor.rotation.y=.55+(1-f)*.9;
      });
      gem.position.y=(i===8?2:.9)+.235*district.h+.52+Math.sin(t*2+i)*.08;
      gem.rotation.y=t*1.35;light.position.copy(gem.position);
      light.material.opacity=i===8?.65+pulse*.35:selected?.95:.54;
      if(i===8){light.scale.setScalar(3.5+pulse*4);gem.scale.setScalar(1.45+pulse*.85)}
      ring.visible=selected;ring.scale.setScalar(1+.04*Math.sin(t*4));
      const p=point.copy(root.position);p.y=i===8?2.55:gem.position.y+.7;p.project(cam);
      const el=labels[i];el.hidden=focus>=0&&!selected;
      el.style.left=Math.max(el.offsetWidth/2+3,Math.min(w-el.offsetWidth/2-3,(1+p.x)*w/2))+'px';
      el.style.top=Math.max(19,(1-p.y)*h/2)+'px';
    });
    paths.forEach(({line,dot},i)=>line.getPoint((t*.35+i*.287)%1,dot.position));
    renderer.render(scene,cam);
  }
  host.classList.add('ready');frame=requestAnimationFrame(draw);
  return ()=>{
    cancelAnimationFrame(frame);observer.disconnect();resize.disconnect();
    host.removeEventListener('pointermove',move);host.removeEventListener('pointerleave',reset);
    scene.traverse(o=>{o.geometry?.dispose();o.material?.dispose()});buildings.dispose();map.dispose();renderer.dispose();
  }
}
