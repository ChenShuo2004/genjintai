import React,{useEffect,useRef,useState} from "react";
import {Play,Pause,RotateCcw,ArrowUpRight,ChevronLeft,ChevronRight,Maximize,Minimize,Box} from "lucide-react";
import {TEAM_BOARD_AREAS as areas} from "../team-board";
import "./city.css";

const demo=[
  [0,"确定搜索词","整理年会视频定制的高意向关键词"],
  [0,"首篇发布","发布第一篇案例拆解，附上咨询入口"],
  [1,"视频号分发","将案例剪成竖版，发布到视频号"],
  [2,"测试新开头","用客户成片做前三秒，测试另一版开头"],
  [0,"复盘咨询","把评论区的高频问题补进笔记正文"],
].map(([i,itemTitle,summary])=>({areaId:areas[i].id,itemTitle,summary}));

export default function ProgressCity({items,records,area,choose,create,view,open}){
  const [step,setStep]=useState(-1),[playing,setPlaying]=useState(false);
  const [paused,pause]=useState(()=>matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [wide,expand]=useState(false);
  const host=useRef(null),state=useRef({});
  const timeline=records.length?records.slice(0,20).reverse():demo;
  const current=timeline[step];
  const selected=current?.areaId||area;
  const focus=areas.findIndex(a=>a.id===selected);
  const channel=areas[focus];
  const relevant=channel?records.filter(r=>r.areaId===selected):records;
  const related=channel?items.filter(i=>i.areaId===selected):items;
  const latest=current||relevant[0];
  const counts=areas.map(a=>(current?timeline.slice(0,step+1):records).filter(r=>r.areaId===a.id).length);
  state.current={focus,counts,paused};
  useEffect(()=>{
    let alive=true,dispose;
    import("./city").then(({mountCity})=>{if(alive)dispose=mountCity(host.current,state)}).catch(()=>{});
    return ()=>{alive=false;dispose?.()};
  },[]);
  useEffect(()=>{
    if(!playing)return;
    if(step>=timeline.length-1){setPlaying(false);return}
    const timer=setTimeout(()=>setStep(s=>s+1),3000);
    return ()=>clearTimeout(timer);
  },[step,playing,timeline.length]);
  useEffect(()=>{
    const close=e=>{if(e.key==="Escape")expand(false)};
    window.addEventListener("keydown",close);
    return ()=>window.removeEventListener("keydown",close);
  },[]);
  function exit(id){setPlaying(false);setStep(-1);choose(id)}
  function play(){
    if(!current||step===timeline.length-1)setStep(0);
    setPlaying(!playing);
  }
  return <section className={'city '+(wide?'city-wide':'')}>
    <div className="city-scene" ref={host}>
      <canvas aria-hidden="true"/>
      {areas.map(({id,name},i)=><button key={id} className="district" aria-pressed={focus===i}
        onClick={()=>exit(selected===id?"all":id)}>{name}<b>{counts[i]}</b></button>)}
    </div>
    <div className="city-controls">
      <button aria-label={paused?"开启动效":"暂停动效"} title={paused?"开启动效":"暂停动效"} onClick={()=>{pause(!paused);setPlaying(false)}}>{paused?<Play/>:<Pause/>}</button>
      <button aria-label={wide?"缩小":"放大"} onClick={()=>expand(!wide)}>{wide?<Minimize/>:<Maximize/>}</button>
    </div>
    <div className="city-hud">
      <div className="city-id"><Box size={16}/> {current?records.length?"推进回放":"演示数据 · 不计入统计":"渠道总览"}　/　{current?String(step+1).padStart(2,"0")+" − "+timeline.length:"3D"}</div>
      <h2>{channel?.name||"团队推进"}</h2>
      <div className="city-count"><strong>{current?counts[focus]:relevant.length}</strong> 条推进　{!current&&<>{related.length} 个事项</>}</div>
      <div className="city-note" key={selected+step+(latest?.id||"")}>
        <b>{latest?.itemTitle||related[0]?.title||channel?.description||"从第一条推进开始"}</b>
        <p>{latest?.summary||related[0]?.currentFocus||(channel?"新建事项，在日报中关联并提交。":"点击楼宇标签查看渠道。每条记录点亮一层，楼高展示前 8 条，数字显示全部。")}</p>
        {latest?.memberName&&<small>{latest.memberName}　·　{latest.date}</small>}
      </div>
      <div className="city-actions">
        {current||channel?<button onClick={()=>exit("all")}><RotateCcw/>返回总览</button>:null}
        {latest?.id?<button onClick={()=>view(latest)}>查看详情<ArrowUpRight/></button>:!current&&channel?<button onClick={()=>related.length?open(related[0].id):create(selected)}>{related.length?"查看事项":"新建事项"}<ArrowUpRight/></button>:null}
      </div>
    </div>
    <div className="city-replay">
      <button onClick={play}>{playing?<Pause/>:<Play/>}{playing?"暂停":current&&step<timeline.length-1?"继续":records.length?"推进回放":"播放演示"}</button>
      <button aria-label="上一条" disabled={step<=0} onClick={()=>{setPlaying(false);setStep(step-1)}}><ChevronLeft/></button>
      <div>{timeline.map((r,i)=><button key={i} aria-label={'回放第'+(i+1)+'条'} title={r.itemTitle} className={i<=step?"seen":""} onClick={()=>{setPlaying(false);setStep(i)}}/>)}</div>
      <button aria-label="下一条" disabled={step>=timeline.length-1} onClick={()=>{setPlaying(false);setStep(step+1)}}><ChevronRight/></button>
      <span>{records.length?'最近 '+timeline.length+' 条':'示例 · 5 步'}</span>
    </div>
  </section>
}
