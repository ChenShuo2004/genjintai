import React, {useEffect,useRef} from "react";
import {ArrowUpRight, ChevronRight, Plus, Globe2, Scissors, Blocks, Music2, Video, BookOpen, Layers, ShoppingBag, Sparkles, Send} from "lucide-react";
import {TEAM_BOARD_AREAS,normalizeSocialAccount,socialPlatformGroups} from "../team-board";
import "./overview.css";

// Static glass sculptures, independent of the metric values.
function Sculpture({index,hue}){
  const canvas=useRef(null);
  useEffect(()=>{
    const c=canvas.current.getContext("2d");
    c.setTransform(2,0,0,2,120,120);
    c.clearRect(-60,-60,120,120);
    const points=[];
    for(let i=0;i<850;i++){
      const t=i*Math.PI/425;
      const r=29+8*Math.cos(3*t);
      const [x,y,z]=[
        [r*Math.sin(2*t),r*Math.cos(2*t),16*Math.sin(3*t)],
        [37*Math.cos(t),32*Math.sin(2*t),26*Math.sin(t)],
        [(27+10*Math.cos(5*t))*Math.cos(t),(27+10*Math.cos(5*t))*Math.sin(t),12*Math.sin(5*t)],
        [35*Math.cos(3*t),35*Math.sin(2*t),20*Math.sin(3*t)]
      ][index];
      points.push([x*.94+y*.34,y*.94-x*.34,z]);
    }
    points.sort((a,b)=>a[2]-b[2]);
    for(const [x,y,z] of points){
      const size=11+z*.07;
      const g=c.createRadialGradient(x-4,y-6,0,x,y,size);
      for(const [stop,light,shift] of [[0,99,-10],[.27,84,-14],[.55,64,0],[.85,38,14],[1,75,2]])
        g.addColorStop(stop,`hsl(${hue+shift+x*.2} 95% ${Math.min(100,light+z*.55)}%)`);
      c.fillStyle=g;c.beginPath();c.arc(x,y,size,0,Math.PI*2);c.fill();
    }
  },[index,hue]);
  return <canvas aria-hidden="true" ref={canvas} width="240" height="240"/>;
}

export function Metrics({rows}){
  return <div className="bo-metrics">{rows.map(([label,value,detail,action],i)=>{
    const hue=[230,163,26,276][i];
    return <button key={label} onClick={action} style={{"--h":hue}}>
      <span>{label}<ArrowUpRight size={13}/></span>
      <strong>{value}</strong><small>{detail}</small>
      <Sculpture index={i} hue={hue}/>
    </button>
  })}</div>
}

const marks=[BookOpen,Video,Music2,Blocks,Scissors,Globe2,ShoppingBag,Sparkles,Layers];
export function Channels({items,accounts,records,choose,create}){
  const registered=accounts.map(a=>normalizeSocialAccount(a));
  const channels=TEAM_BOARD_AREAS.filter(a=>a.id!=="ops-system");
  const covered=channels.filter(a=>items.some(item=>item.areaId===a.id)).length;
  return <section className="bo-panel">
    <header><h2>渠道布局</h2><small>已布局　{covered} / {channels.length}</small></header>
    {TEAM_BOARD_AREAS.map(({id,name,accent,description},i)=>{
      const Icon=marks[i];
      const tasks=items.filter(a=>a.areaId===id);
      const linked=registered.filter(a=>a.platform===name || socialPlatformGroups.some(group=>group.areaId===id && group.platforms.includes(a.platform)));
      const owners=[...new Set([...tasks,...linked].map(a=>a.owner).filter(Boolean))];
      const latest=records.find(a=>a.areaId===id);
      return <React.Fragment key={id}>
        {id==="ops-system" && <header><h2>内部协作</h2></header>}
        <div className="bo-channel">
        <button onClick={()=>choose(id)}>
          <span style={{background:accent}}><Icon size={18}/></span>
          <div><b>{name}</b><small>{owners.join("、")||"待分配"}</small></div>
          <div className="bo-last">{latest?.summary||tasks[0]?.title|| (linked.length?linked.length+" 个账号":description)}</div>
          <small>{tasks.length} 项</small><ChevronRight size={14}/>
        </button>
        <button aria-label={"新建"+name+"事项"} title={"新建"+name+"事项"} onClick={()=>create(id)}><Plus size={16}/></button>
      </div></React.Fragment>
    })}
  </section>
}

export function EmptyFeed({write}){
  return <div className="bo-empty">
    <svg viewBox="0 0 220 110" width="205" aria-hidden="true">
      <path d="M8 89 C120 108 109 32 71 57 S103 118 157 43" fill="none" stroke="#829afa" strokeWidth="1.6" strokeDasharray="4 5"/>
      <g transform="translate(119 5) rotate(8 36 34)"><path fill="#a5bcff" d="M0 36 78 0 30 70 25 48Z"/><path fill="#3146ac" d="M25 48 78 0 30 70Z"/><path fill="#5878ff" d="M78 0 33 50 60 63Z"/></g>
    </svg>
    <b>还没有团队动态</b><p>在日报中关联渠道事项，<br/>成员的最新进展就会出现在这里。</p>
    {write&&<button onClick={write}><Send size={14}/>去写日报</button>}
  </div>
}
