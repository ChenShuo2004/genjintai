import React,{useEffect,useRef,useState} from "react";
import {Play,Pause,RotateCcw,ArrowUpRight,ChevronLeft,ChevronRight,Maximize,Minimize,Box} from "lucide-react";
import {TEAM_BOARD_AREAS as areas} from "../team-board";
import "./city.css";

const platforms=areas.filter(a=>a.id!=="ops-system");
const cityAreas=[...platforms,{id:"hub",name:"自有流量中心"}];
const demo=[
  [0,"确定搜索词","整理年会视频定制的高意向关键词"],
  [0,"首篇发布","发布第一篇案例拆解，附上咨询入口"],
  [1,"视频号分发","将案例剪成竖版，发布到视频号"],
  [2,"测试新开头","用客户成片做前三秒，测试另一版开头"],
  [6,"商品上架","在淘宝和闲鱼上架年会视频定制服务"],
  [7,"发布制作教程","在即梦分享年会开场模板和制作步骤"],
  [0,"复盘咨询","把评论区的高频问题补进笔记正文"],
].map(([i,itemTitle,summary])=>({areaId:areas[i].id,itemTitle,summary}));

export default function ProgressCity({editAccounts,stats,showTraffic,items,records,area,choose,create,view,open}){
  const [step,setStep]=useState(-1),[playing,setPlaying]=useState(false);
  const [paused,pause]=useState(()=>matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [wide,expand]=useState(false);
  const host=useRef(null),state=useRef({});
  const timeline=records.length?records.slice(0,20).reverse():demo;
  const current=timeline[step];
  const [hubOpen,setHubOpen]=useState(false);
  const hub=hubOpen && !current && area==="all";
  const selected=current?.areaId||area;
  const focus=cityAreas.findIndex(a=>a.id===(hub?"hub":selected));
  const channel=areas.find(a=>a.id===selected);
  const relevant=channel?records.filter(r=>r.areaId===selected):records;
  const related=channel?items.filter(i=>i.areaId===selected):items;
  const latest=current||relevant[0];
  const counts=platforms.map(a=>(current?timeline.slice(0,step+1):records).filter(r=>r.areaId===a.id).length);
  counts.push(counts.reduce((sum,n)=>sum+n,0));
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
  function exit(id){setPlaying(false);setStep(-1);setHubOpen(id==="hub");choose(id==="hub"?"all":id)}
  function play(){
    setHubOpen(false);
    if(!current||step===timeline.length-1)setStep(0);
    setPlaying(!playing);
  }
  return <section className={'city '+(wide?'city-wide':'')}>
    <div className="city-scene" ref={host}>
      <canvas aria-hidden="true"/>
      {cityAreas.map(({id,name},i)=><button key={id} className={id==="hub"?"district hub":"district"} aria-pressed={focus===i}
        onClick={()=>exit(focus===i?"all":id)}>{name}<b>{counts[i]}</b></button>)}
    </div>
    <div className="city-controls">
      {!current && selected!=="ops-system" && <button onClick={()=>editAccounts(selected)}>快捷编辑</button>}
      <button aria-label={paused?"开启动效":"暂停动效"} title={paused?"开启动效":"暂停动效"} onClick={()=>{pause(!paused);setPlaying(false)}}>{paused?<Play/>:<Pause/>}</button>
      <button aria-label={wide?"缩小":"放大"} onClick={()=>expand(!wide)}>{wide?<Minimize/>:<Maximize/>}</button>
    </div>
    <div className="city-hud">
      <div className="city-id"><Box size={16}/> {current?records.length?"推进回放":"演示数据 · 不计入统计":"渠道总览"}　/　{current?String(step+1).padStart(2,"0")+" − "+timeline.length:"3D"}</div>
      {hub ? <>
        <h2>自有流量中心</h2>
        <div className="hub-stats">
          {[["运营账号",stats.activeAccountCount],["全平台粉丝",stats.totalFollowers],["渠道推进",counts.at(-1)],["累计成交",stats.deals]].map(([label,n])=>
            <div key={label}>{label}<strong>{Number(n||0).toLocaleString("zh-CN")}</strong></div>)}
        </div>
        <div className="city-actions"><button onClick={()=>exit("all")}><RotateCcw/>返回总览</button><button onClick={showTraffic}>流量数据<ArrowUpRight/></button></div>
      </> : <>
      <h2>{channel?.name||"团队推进"}</h2>
      <div className="city-count"><strong>{current?timeline.slice(0,step+1).filter(r=>r.areaId===selected).length:relevant.length}</strong> 条推进　{!current&&<>{related.length} 个事项</>}</div>
      <div className="city-note" key={selected+step+(latest?.id||"")}>
        <b>{latest?.itemTitle||related[0]?.title||channel?.description||"从第一条推进开始"}</b>
        <p>{latest?.summary||related[0]?.currentFocus||(channel?"新建事项，在日报中关联并提交。":"点击楼宇标签查看渠道。每条记录点亮一层，楼高展示前 8 条，数字显示全部。")}</p>
        {latest?.memberName&&<small>{latest.memberName}　·　{latest.date}</small>}
      </div>
      <div className="city-actions">
        {current||channel?<button onClick={()=>exit("all")}><RotateCcw/>返回总览</button>:null}
        {latest?.id?<button onClick={()=>view(latest)}>查看详情<ArrowUpRight/></button>:!current&&channel?<button onClick={()=>related.length?open(related[0].id):create(selected)}>{related.length?"查看事项":"新建事项"}<ArrowUpRight/></button>:null}
      </div>
      </>}
    </div>
    <div className="city-replay">
      <button onClick={play}>{playing?<Pause/>:<Play/>}{playing?"暂停":current&&step<timeline.length-1?"继续":records.length?"推进回放":"播放演示"}</button>
      <button aria-label="上一条" disabled={step<=0} onClick={()=>{setPlaying(false);setStep(step-1)}}><ChevronLeft/></button>
      <div>{timeline.map((r,i)=><button key={i} aria-label={'回放第'+(i+1)+'条'} title={r.itemTitle} className={i<=step?"seen":""} onClick={()=>{setPlaying(false);setStep(i)}}/>)}</div>
      <button aria-label="下一条" disabled={step>=timeline.length-1} onClick={()=>{setPlaying(false);setStep(step+1)}}><ChevronRight/></button>
      <span>{records.length?'最近 '+timeline.length+' 条':'示例 · '+timeline.length+' 步'}</span>
    </div>
  </section>
}
