import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Download, Trash2 } from 'lucide-react';
import { supabase, isSupabaseConfigured } from '../supabase';
import { deleteReviewImages, exportReviewMarkdown, getReviewImage, imageIds, saveReviewImage } from '../reviewImages';

const keyFor = id => `genjintai-local-reviews-v1-${id}`;
const preferenceKeyFor = id => `genjintai-review-booking-preference-v1-${id}`;
const readPreference = id => {
  try {
    const x=JSON.parse(localStorage.getItem(preferenceKeyFor(id))||'{}');
    return {
      mode:['single','count','month'].includes(x.mode)?x.mode:'month',
      interval:Number.isInteger(Number(x.interval))&&Number(x.interval)>=1&&Number(x.interval)<=90?Number(x.interval):4,
      count:Number.isInteger(Number(x.count))&&Number(x.count)>=1&&Number(x.count)<=30?Number(x.count):4,
    };
  } catch { return {mode:'month',interval:4,count:4}; }
};
const today = () => { const d=new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
const readLocal = id => { try { const x=JSON.parse(localStorage.getItem(keyFor(id))||'{}'); return x && typeof x==='object' && !Array.isArray(x) ? x : {}; } catch { return {}; } };
const safeName = s => String(s||'').replace(/[\\/:*?"<>|]/g,'-');
const monthKey = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;
const plannedDates = (start,mode,interval,count) => {
  if(!start)return [];
  if(mode==='single')return [start];
  const step=Number(interval), total=Number(count);
  if(!Number.isInteger(step)||step<1||step>90)return [];
  if(mode==='count'&&(!Number.isInteger(total)||total<1||total>30))return [];
  const result=[];
  for(let i=0;i<(mode==='count'?total:31);i++){
    const d=new Date(`${start}T12:00:00`);d.setDate(d.getDate()+i*step);
    const key=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
    if(mode==='month'&&!key.startsWith(start.slice(0,7)))break;
    result.push(key);
  }
  return result;
};
function ReviewImagePreview({memberId,id}) {
  const [url,setUrl]=useState('');
  useEffect(()=>{let active=true;let objectUrl='';getReviewImage(memberId,id).then(record=>{if(active&&record){objectUrl=URL.createObjectURL(record.blob);setUrl(objectUrl)}}).catch(()=>{});return()=>{active=false;if(objectUrl)URL.revokeObjectURL(objectUrl)}},[memberId,id]);
  return <div className="relative overflow-hidden rounded-lg border bg-muted/20">{url?<img src={url} alt="复盘图片预览" className="max-h-48 w-full object-contain"/>:<span className="block p-3 text-xs text-muted-foreground">图片未在本机找到</span>}</div>;
}

export default function ReviewCalendar({currentMember,members}) {
  const [month,setMonth]=useState(()=>{const d=new Date();return new Date(d.getFullYear(),d.getMonth(),1)});
  const [checkins,setCheckins]=useState([]);
  const [schedules,setSchedules]=useState([]);
  const [upcoming,setUpcoming]=useState([]);
  const [batches,setBatches]=useState([]);
  const [legacyStatus,setLegacyStatus]=useState([]);
  const [newSchedules,setNewSchedules]=useState([]);
  const [bookingMode,setBookingMode]=useState(()=>readPreference(currentMember.id).mode);
  const [intervalDays,setIntervalDays]=useState(()=>readPreference(currentMember.id).interval);
  const [bookingCount,setBookingCount]=useState(()=>readPreference(currentMember.id).count);
  const [local,setLocal]=useState(()=>readLocal(currentMember.id));
  const [date,setDate]=useState(today);
  const [body,setBody]=useState('');
  const [selected,setSelected]=useState([]);
  const [deletePendingDate,setDeletePendingDate]=useState(null);
  const [status,setStatus]=useState('');
  const [busy,setBusy]=useState(false);
  const bodyRef=useRef(null);
  const isObserver=Boolean(currentMember.isObserver);
  const year=month.getFullYear(), monthIndex=month.getMonth();
  const first=new Date(year,monthIndex,1).getDay();
  const days=new Date(year,monthIndex+1,0).getDate();
  const cells=Array.from({length:Math.ceil((first+days)/7)*7},(_,i)=>i-first+1);
  const myId=String(currentMember.id);
  const visibleCheckins=useMemo(()=>checkins.filter(e=>isObserver||String(e.member_id)===myId),[checkins,isObserver,myId]);
  const visibleSchedules=useMemo(()=>schedules.filter(e=>isObserver||String(e.member_id)===myId),[schedules,isObserver,myId]);
  const byDate=useMemo(()=>{const map=new Map(); for(const e of visibleSchedules)map.set(e.review_date,[...(map.get(e.review_date)||[]),{...e,scheduled:true}]); for(const e of visibleCheckins){const list=map.get(e.review_date)||[];if(!list.some(x=>String(x.member_id)===String(e.member_id)))list.push(e);map.set(e.review_date,list)} return map},[visibleCheckins,visibleSchedules]);
  const localDates=Object.keys(local).filter(d=>typeof local[d]==='string'&&local[d].trim()).sort();
  const legacyDates=localDates.filter(d=>d<'2026-12-20');
  const legacyDone=legacyStatus.some(x=>String(x.member_id)===myId);
  const selectedCheckin=visibleCheckins.some(e=>e.review_date===date&&String(e.member_id)===myId);
  const selectedSchedule=visibleSchedules.some(e=>e.review_date===date&&String(e.member_id)===myId);
  const plan=plannedDates(date,bookingMode,intervalDays,bookingCount);
  const mySchedules=upcoming;
  const batchedDates=new Set(batches.filter(b=>String(b.member_id)===myId).flatMap(b=>b.review_dates||[]));
  const unbatchedScheduleDates=newSchedules.filter(e=>!batchedDates.has(e.review_date)).map(e=>e.review_date).sort();
  const progress=Math.min(4,unbatchedScheduleDates.length);
  const nextPackingDate=unbatchedScheduleDates[3];
  const isChecked=(memberId,d)=>visibleCheckins.some(e=>String(e.member_id)===String(memberId)&&e.review_date===d);
  const loadCloud=async()=>{
    if(!isSupabaseConfigured){setStatus('云端未配置，暂时无法读取日历。');return}
    const from=`${monthKey(month)}-01`,to=`${monthKey(new Date(year,monthIndex+1,1))}-01`;
    let cq=supabase.from('review_checkins').select('member_id,review_date').gte('review_date',from).lt('review_date',to);
    let sq=supabase.from('review_schedules').select('member_id,review_date').gte('review_date',from).lt('review_date',to);
    if(!isObserver){cq=cq.eq('member_id',myId);sq=sq.eq('member_id',myId)}
    const [c,s]=await Promise.all([cq,sq]);
    if(c.error||s.error){setStatus(`日历加载失败：${(c.error||s.error).message}`);return}
    setCheckins(c.data||[]);setSchedules(s.data||[]);
    if(!isObserver){const {data:future,error:futureError}=await supabase.from('review_schedules').select('member_id,review_date').eq('member_id',myId).gte('review_date',today()).order('review_date').limit(100);if(futureError)setStatus(`排期加载失败：${futureError.message}`);else setUpcoming(future||[])}
  };
  const loadBatches=async()=>{
    if(!isSupabaseConfigured)return;
    let bq=supabase.from('review_md_batches').select('id,member_id,batch_no,review_dates,created_at,sent_at').order('created_at',{ascending:false});
    if(!isObserver)bq=bq.eq('member_id',myId);
    const {data,error}=await bq;
    if(error){setStatus(`MD 打包状态加载失败：${error.message}`);return}
    setBatches(data||[]);
    if(!isObserver){
      const {data:recent,error:recentError}=await supabase.from('review_schedules').select('review_date').eq('member_id',myId).gte('review_date','2026-12-20').order('review_date');
      if(recentError)setStatus(`排期计数加载失败：${recentError.message}`);else setNewSchedules(recent||[]);
    }
  };
  const loadLegacy=async()=>{
    if(!isSupabaseConfigured)return;
    let q=supabase.from('review_legacy_pack_status').select('member_id,completed_at');
    if(!isObserver)q=q.eq('member_id',myId);
    const {data,error}=await q;
    if(error)setStatus(`历史打包状态加载失败：${error.message}`);else setLegacyStatus(data||[]);
  };
  useEffect(()=>{loadCloud()},[year,monthIndex,myId]);
  useEffect(()=>{loadLegacy()},[myId,isObserver]);
  useEffect(()=>{loadBatches()},[myId,isObserver]);
  useEffect(()=>{setLocal(readLocal(myId));setSelected([]);setDeletePendingDate(null);const preference=readPreference(myId);setBookingMode(preference.mode);setIntervalDays(preference.interval);setBookingCount(preference.count)},[myId]);
  useEffect(()=>{
    if(isObserver||!isSupabaseConfigured)return;
    let active=true;
    supabase.from('review_booking_preferences').select('booking_mode,interval_days,booking_count').eq('member_id',myId).maybeSingle()
      .then(({data,error})=>{
        if(!active)return;
        if(error){setStatus(`排期偏好读取失败，已使用本机设置：${error.message}`);return}
        if(!data)return;
        const preference={mode:data.booking_mode,interval:data.interval_days,count:data.booking_count};
        setBookingMode(preference.mode);setIntervalDays(preference.interval);setBookingCount(preference.count);
        try{localStorage.setItem(preferenceKeyFor(myId),JSON.stringify(preference))}catch{}
      });
    return ()=>{active=false};
  },[myId,isObserver]);
  useEffect(()=>{setBody(local[date]||'')},[date,myId,local]);
  const persist=next=>{try{localStorage.setItem(keyFor(myId),JSON.stringify(next));setLocal(next);return true}catch{setStatus('本机保存失败，请先导出 Markdown 备份。');return false}};
  const saveLocal=()=>{if(!body.trim()){setStatus('请先填写复盘正文。');return}if(persist({...local,[date]:body}))setStatus('本机复盘已保存；再次选择这天可继续修改。')};
  const deleteLocal=async d=>{const oldBody=local[d];const next={...local};delete next[d];if(persist(next)){setSelected(v=>v.filter(x=>x!==d));setDeletePendingDate(null);setStatus(`已删除本机 ${d} 的复盘正文。`);const remaining=Object.values(next).join('\n');const unused=imageIds(oldBody).filter(id=>!remaining.includes(`review-image:${id}`));if(unused.length)await deleteReviewImages(myId,unused.map(id=>`review-image:${id}`).join('\n')).catch(()=>{})}};
  const exportMarkdown=async(name,markdown,success)=>{try{const format=await exportReviewMarkdown(name,markdown,myId);setStatus(`${success}${format==='zip'?' 含图片，已导出 ZIP（内含 MD 和图片文件）。':''}`)}catch(error){setStatus(`导出失败：${error.message}`)}};
  const exportOne=()=>{if(!body.trim()){setStatus('请先填写复盘正文。');return}exportMarkdown(`四天复盘_${safeName(currentMember.name)}_${date}.md`,`# 四天复盘｜${currentMember.name}｜${date}\n\n${body.trim()}\n`,'当前日期已导出。')};
  const exportSelected=()=>{const dates=localDates.filter(d=>selected.includes(d));if(!dates.length){setStatus('请先勾选要导出的本机复盘。');return}exportMarkdown(`四天复盘汇总_${safeName(currentMember.name)}.md`,`# 四天复盘汇总｜${currentMember.name}\n\n`+dates.map(d=>`## ${d}\n\n${local[d].trim()}\n`).join('\n---\n\n'),`已导出 ${dates.length} 条复盘。`)};
  const exportBatch=batch=>{
    const missing=batch.review_dates.filter(d=>!local[d]?.trim());
    if(missing.length){setStatus(`本机缺少 ${missing.join('、')} 的正文，请到保存它们的设备导出。`);return}
    exportMarkdown(`四天复盘_${safeName(currentMember.name)}_第${batch.batch_no}包.md`,`# 四天复盘｜${currentMember.name}｜第 ${batch.batch_no} 包\n\n`+batch.review_dates.map(d=>`## ${d}\n\n${local[d].trim()}\n`).join('\n---\n\n'),`第 ${batch.batch_no} 包已导出。发送给思考中后，再点“我已发送”。`);
  };
  const exportLegacy=()=>{
    if(!legacyDates.length){setStatus('当前浏览器没有 12 月 20 日以前保存的复盘。');return}
    exportMarkdown(`历史复盘_${safeName(currentMember.name)}_截至2026-12-19.md`,`# 历史复盘｜${currentMember.name}\n\n`+legacyDates.map(d=>`## ${d}\n\n${local[d].trim()}\n`).join('\n---\n\n'),`已导出本机的 ${legacyDates.length} 条历史复盘。发给思考中后，再点打包完成。`);
  };
  const addImages=async(files,start,end)=>{
    const images=[...files].filter(file=>file.type.startsWith('image/'));
    if(!images.length)return;
    try{
      const refs=[];
      for(const file of images){const id=await saveReviewImage(myId,file);refs.push(`![图片](review-image:${id})`)}
      const prefix=body.slice(0,start),suffix=body.slice(end);
      const insertion=`${prefix&&!prefix.endsWith('\n')?'\n':''}${refs.join('\n\n')}\n`;
      setBody(prefix+insertion+suffix);
      setStatus(`已加入 ${images.length} 张图片。保存到本机后，导出会包含图片。`);
      requestAnimationFrame(()=>{if(bodyRef.current){bodyRef.current.focus();bodyRef.current.setSelectionRange(start+insertion.length,start+insertion.length)}});
    }catch(error){setStatus(`图片保存失败：${error.message}`)}
  };
  const markLegacy=async done=>{
    if(done&&!window.confirm('确认已把过去的复盘全部打包并发给思考中？'))return;
    setBusy(true);
    const {error}=await supabase.rpc('set_review_legacy_pack_done',{p_member_id:myId,p_done:done});
    setBusy(false);
    if(error){setStatus(`历史打包状态保存失败：${error.message}`);return}
    setStatus(done?'已记录历史复盘打包完成。':'已撤销历史打包完成标记。');await loadLegacy();
  };
  const setBatchSent=async(batch,sent)=>{
    if(sent&&!window.confirm(`确认已把第 ${batch.batch_no} 包 MD 发给思考中？这里只记录声明，不上传文件。`))return;
    setBusy(true);
    const {error}=await supabase.rpc('set_review_md_batch_sent',{p_batch_id:batch.id,p_member_id:myId,p_sent:sent});
    setBusy(false);
    if(error){setStatus(`提交状态保存失败：${error.message}`);return}
    setStatus(sent?'已记录“我已发送”。':'已撤销发送标记。');await loadBatches();
  };
  const toggleCloud=async(kind,reviewDate,remove)=>{
    if(!isSupabaseConfigured){setStatus('云端未配置，无法保存日期。');return}
    setBusy(true);
    const fn=kind==='schedule'?'set_review_schedule':'set_review_checkin';
    const {error}=await supabase.rpc(fn,{p_member_id:myId,p_review_date:reviewDate,p_remove:remove});
    setBusy(false);
    if(error){setStatus(`云端操作失败：${error.message}`);return}
    setStatus(kind==='schedule'?(remove?'已撤销预约。':'已预约复盘日期。'):(remove?'已撤销复盘登记。':'已登记这天的复盘。'));
    await loadCloud();
    if(kind==='schedule')await loadBatches();
  };
  const reserve=async()=>{
    if(!date||date<today()){setStatus('只能预约今天或未来的日期。');return}
    if(!plan.length){setStatus('请填写有效的间隔天数和预约次数。');return}
    const limit=new Date(`${today()}T12:00:00`);limit.setDate(limit.getDate()+365);
    if(new Date(`${plan.at(-1)}T12:00:00`)>limit){setStatus('最后一次预约超过未来一年，请减少次数或间隔。');return}
    if(!isSupabaseConfigured){setStatus('云端未配置，无法预约。');return}
    setBusy(true);let saved=0;let failed='';
    for(const d of plan){
      const {error}=await supabase.rpc('set_review_schedule',{p_member_id:myId,p_review_date:d,p_remove:false});
      if(error){failed=`${d} 保存失败：${error.message}`;break}
      saved++;
    }
    let preferenceNote='';
    if(saved){
      const preference={mode:bookingMode,interval:Number(intervalDays),count:Number(bookingCount)};
      try{localStorage.setItem(preferenceKeyFor(myId),JSON.stringify(preference))}catch{preferenceNote=' 本机未能记住偏好。'}
      const {error:preferenceError}=await supabase.from('review_booking_preferences').upsert({member_id:myId,booking_mode:preference.mode,interval_days:preference.interval,booking_count:preference.count,updated_at:new Date().toISOString()},{onConflict:'member_id'});
      if(preferenceError)preferenceNote+=` 云端偏好保存失败：${preferenceError.message}`;
    }
    setBusy(false);
    setStatus((failed?`已处理 ${saved} 次；${failed}`:`已预约 ${saved} 个日期${bookingMode==='month'?'，到本月末为止':''}。`)+preferenceNote);
    await loadCloud();
    await loadBatches();
  };
  const removeSchedule=async d=>{
    if(!window.confirm(`删除 ${d} 的预约？`))return;
    await toggleCloud('schedule',d,true);
  };
  const clearMonth=async()=>{
    const dates=visibleSchedules.filter(e=>String(e.member_id)===myId).map(e=>e.review_date);
    if(!dates.length)return;
    if(!window.confirm(`删除 ${year} 年 ${monthIndex+1} 月的 ${dates.length} 个预约？`))return;
    setBusy(true);let removed=0;
    for(const d of dates){const {error}=await supabase.rpc('set_review_schedule',{p_member_id:myId,p_review_date:d,p_remove:true});if(error){setStatus(`已删除 ${removed} 个；${d} 删除失败：${error.message}`);break}removed++}
    setBusy(false);if(removed===dates.length)setStatus(`已删除本月 ${removed} 个预约。`);await loadCloud();await loadBatches();
  };
  const move=n=>setMonth(new Date(year,monthIndex+n,1));
  const countFor=m=>visibleCheckins.filter(e=>String(e.member_id)===String(m.id)).length;
  const chooseDate=d=>{setDate(d)};
  return <main className="mx-auto max-w-7xl space-y-5 px-4 py-6 pb-24 sm:px-6 lg:px-8">
    <div className="flex flex-wrap items-end justify-between gap-4"><div><div className="flex items-center gap-2 text-sm text-muted-foreground"><CalendarDays size={16}/> 四天复盘</div><h1 className="mt-1 text-3xl font-semibold tracking-tight">{year} 年 {monthIndex+1} 月</h1><p className="mt-1 text-sm text-muted-foreground">灰色是已预约，成员颜色是已登记复盘。云端不保存正文。</p></div><div className="flex items-center gap-2"><button className="rounded-lg border px-3 py-2 text-sm hover:bg-muted" onClick={()=>move(-1)} aria-label="上个月"><ChevronLeft size={17}/></button><button className="rounded-lg border px-3 py-2 text-sm hover:bg-muted" onClick={()=>setMonth(new Date(new Date().getFullYear(),new Date().getMonth(),1))}>今天</button><button className="rounded-lg border px-3 py-2 text-sm hover:bg-muted" onClick={()=>move(1)} aria-label="下个月"><ChevronRight size={17}/></button></div></div>
    <div className="grid gap-5 xl:grid-cols-[240px_minmax(0,1fr)]"><aside className="rounded-xl border bg-background p-4"><h2 className="text-sm font-semibold">{isObserver?'成员颜色 · 本月完成次数':'我的复盘排期'}</h2>{isObserver?<div className="mt-4 space-y-3">{members.map(m=><div key={m.id} className="flex items-center justify-between gap-2 text-sm"><span className="flex items-center gap-2"><i className="size-2.5 rounded-full" style={{background:m.color}}/>{m.name}</span><span className="tabular-nums text-muted-foreground">{countFor(m)}</span></div>)}</div>:<><div className="mt-4 rounded-lg border bg-muted/20 p-3"><div className="text-sm font-medium">{date}</div><div className="mt-1 text-xs text-muted-foreground">点击日历日期，再预约或撤销。排期设置会按成员记住，下次打开可直接沿用。</div><select value={bookingMode} onChange={e=>setBookingMode(e.target.value)} className="mt-3 w-full rounded-lg border bg-background px-3 py-2 text-sm" aria-label="预约方式"><option value="single">只预约这一天</option><option value="count">排指定次数</option><option value="month">排到本月末</option></select>{bookingMode!=='single'&&<label className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">每 <input type="number" min="1" max="90" value={intervalDays} onChange={e=>setIntervalDays(e.target.value)} aria-label="间隔天数" className="w-16 rounded-lg border bg-background px-2 py-1.5 text-center text-sm text-foreground"/> 天写一次</label>}{bookingMode==='count'&&<label className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">排 <input type="number" min="1" max="30" value={bookingCount} onChange={e=>setBookingCount(e.target.value)} aria-label="预约次数" className="w-16 rounded-lg border bg-background px-2 py-1.5 text-center text-sm text-foreground"/> 次</label>}<p className="mt-2 text-xs text-muted-foreground">{plan.length?`将预约 ${plan.length} 天：${plan[0]}${plan.length>1?` 至 ${plan.at(-1)}`:''}`:'请填写有效的排期参数'}</p><button disabled={busy||!date||date<today()||!plan.length} onClick={reserve} className="mt-3 w-full rounded-lg border bg-background px-3 py-2 text-sm font-medium hover:bg-muted disabled:opacity-50">确认预约</button>{selectedSchedule&&<button onClick={()=>removeSchedule(date)} disabled={busy} className="mt-2 w-full rounded-lg border px-3 py-2 text-sm text-destructive hover:bg-destructive/10 disabled:opacity-50">删除这天的预约</button>}</div><div className="mt-5 flex items-center justify-between border-t pt-4 text-xs font-semibold"><span>接下来的预约</span><button onClick={clearMonth} disabled={busy||!visibleSchedules.some(e=>String(e.member_id)===myId)} className="font-normal text-muted-foreground hover:text-destructive disabled:opacity-40">清空本月</button></div><div className="mt-2 space-y-2">{mySchedules.length?mySchedules.map(e=><div key={e.review_date} className="flex items-center justify-between gap-2 text-xs"><button onClick={()=>{chooseDate(e.review_date);const x=new Date(`${e.review_date}T12:00:00`);setMonth(new Date(x.getFullYear(),x.getMonth(),1))}} className="underline-offset-2 hover:underline">{e.review_date}</button><span className={isChecked(myId,e.review_date)?'text-primary':'text-muted-foreground'}>{isChecked(myId,e.review_date)?'已复盘':'待复盘'}</span><button onClick={()=>removeSchedule(e.review_date)} disabled={busy} title="删除预约" aria-label={`删除 ${e.review_date} 的预约`} className="rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive disabled:opacity-40"><Trash2 size={13}/></button></div>):<p className="text-xs text-muted-foreground">还没有预约。</p>}</div></>}<p className="mt-6 border-t pt-4 text-xs leading-5 text-muted-foreground">{isObserver?'彩色标记表示已登记，不代表正文已上传或被阅读。':'预约日期保存在云端；当天 9:01 提醒仍未登记的人。'}</p></aside>
    <div className="overflow-hidden rounded-xl border bg-background"><div className="grid grid-cols-7 border-b bg-muted/30 text-center text-xs text-muted-foreground">{['周日','周一','周二','周三','周四','周五','周六'].map(x=><div className="py-3" key={x}>{x}</div>)}</div><div className="grid grid-cols-7">{cells.map((day,i)=>{const valid=day>0&&day<=days;const d=valid?`${monthKey(month)}-${String(day).padStart(2,'0')}`:'';const es=byDate.get(d)||[];return <div key={i} role={valid?"button":undefined} tabIndex={valid?0:undefined} onClick={()=>valid&&chooseDate(d)} onKeyDown={e=>{if(valid&&(e.key==="Enter"||e.key===" ")){e.preventDefault();chooseDate(d)}}} className={`min-h-24 border-r border-b p-2 text-left align-top transition-colors sm:min-h-28 ${valid?'hover:bg-muted/40':'bg-muted/15'} ${date===d?'bg-primary/5 ring-1 ring-inset ring-primary/50':''}`}><span className={`inline-grid size-6 place-items-center rounded-full text-xs ${d===today()?'bg-primary text-primary-foreground':''}`}>{valid?day:''}</span><div className="mt-1 space-y-1">{es.map(e=>{const m=members.find(x=>String(x.id)===String(e.member_id))||currentMember;const done=isChecked(e.member_id,d);return <div key={e.member_id} className="truncate rounded px-1.5 py-0.5 text-[11px] font-medium" style={done?{background:`${m.color}20`,color:m.color,borderLeft:`3px solid ${m.color}`}:{background:'#e5e7eb',color:'#6b7280',borderLeft:'3px solid #9ca3af'}}>{m.name} · {done?'已复盘':'待复盘'}</div>})}</div>{!isObserver&&valid&&visibleSchedules.some(e=>String(e.member_id)===myId&&e.review_date===d)&&<button type="button" onClick={e=>{e.stopPropagation();removeSchedule(d)}} disabled={busy} aria-label={`删除 ${d} 的预约`} title="删除预约" className="mt-1 rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"><Trash2 size={13}/></button>}</div>})}</div></div></div>
    <section className="rounded-xl border bg-background p-5 sm:p-6"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-semibold">历史复盘 · 一次性打包</h2><p className="mt-1 text-xs text-muted-foreground">12 月 20 日以前的复盘单独打包交给思考中；从今天起的预约才计入新的四次一包。</p></div><button onClick={loadLegacy} className="rounded-lg border px-3 py-1.5 text-xs hover:bg-muted">刷新状态</button></div>{isObserver?<div className="mt-4 grid gap-2 sm:grid-cols-4">{members.map(m=><div key={m.id} className="flex items-center justify-between rounded-lg border px-3 py-2 text-sm"><span>{m.name}</span><span className={legacyStatus.some(x=>String(x.member_id)===String(m.id))?'text-emerald-700':'text-amber-700'}>{legacyStatus.some(x=>String(x.member_id)===String(m.id))?'成员标记完成':'待完成'}</span></div>)}</div>:<div className="mt-4 flex flex-wrap items-center gap-3"><span className={`rounded px-2 py-1 text-xs ${legacyDone?'bg-emerald-100 text-emerald-800':'bg-amber-100 text-amber-800'}`}>{legacyDone?'已标记打包完成':'待打包'}</span><button onClick={exportLegacy} disabled={!legacyDates.length} className="rounded-lg border px-3 py-2 text-xs hover:bg-muted disabled:opacity-50">导出本机历史 MD（{legacyDates.length} 条）</button><button onClick={()=>markLegacy(!legacyDone)} disabled={busy} className="rounded-lg border px-3 py-2 text-xs hover:bg-muted disabled:opacity-50">{legacyDone?'撤销完成标记':'我已打包并发送给思考中'}</button><span className="text-xs text-muted-foreground">其他设备保存的历史复盘，请从原设备导出。</span></div>}</section>
    <section className="rounded-xl border bg-background p-5 sm:p-6"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-semibold">{isObserver?'MD 四次一包 · 团队状态':'MD 四次一包'}</h2><p className="mt-1 text-xs text-muted-foreground">{isObserver?'这里只记录成员声明是否已发送，不保存 MD 文件。':`从 2026-12-20 的预约日期开始计数，已排 ${progress}/4 次。${nextPackingDate?`第 4 次是 ${nextPackingDate}，当天提醒打包。`:`还差 ${4-progress} 次排期。`}补登记可在之后完成；过去的复盘另行打包。`}</p></div><button onClick={loadBatches} className="rounded-lg border px-3 py-1.5 text-xs hover:bg-muted">刷新状态</button></div><div className="mt-4 grid gap-3 sm:grid-cols-2">{batches.length?batches.map(batch=>{const owner=members.find(m=>String(m.id)===String(batch.member_id));const missing=isObserver?[]:batch.review_dates.filter(d=>!local[d]?.trim());return <article key={batch.id} className="rounded-lg border p-4"><div className="flex items-center justify-between gap-2"><strong className="text-sm">{isObserver?`${owner?.name||batch.member_id} · `:''}第 {batch.batch_no} 包</strong><span className={`rounded px-2 py-0.5 text-xs ${batch.sent_at?'bg-emerald-100 text-emerald-800':'bg-amber-100 text-amber-800'}`}>{batch.sent_at?'成员标记已发送':'待打包发送'}</span></div><p className="mt-2 text-xs text-muted-foreground">{batch.review_dates.join(' · ')}</p>{!isObserver&&<><div className="mt-3 flex flex-wrap gap-2"><button onClick={()=>exportBatch(batch)} disabled={missing.length>0} className="rounded-lg border px-3 py-1.5 text-xs hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50">导出这四次 MD</button><button onClick={()=>setBatchSent(batch,!batch.sent_at)} disabled={busy} className="rounded-lg border px-3 py-1.5 text-xs hover:bg-muted disabled:opacity-50">{batch.sent_at?'撤销已发送':'我已发送给思考中'}</button></div>{missing.length>0&&<p className="mt-2 text-xs text-muted-foreground">本机缺少 {missing.length} 条正文；可从原设备导出后再发送。</p>}</>}</article>}):<p className="text-xs text-muted-foreground">{isObserver?'暂时没有新的四次一包记录。':'第 4 个预约复盘日到来后，这里会出现待打包记录。'}</p>}</div></section>
    {!isObserver&&<section className="rounded-xl border bg-background p-5 sm:p-6"><div><h2 className="font-semibold">我的复盘</h2><p className="text-xs text-muted-foreground">正文仅保存在当前浏览器。选择下方日期可修改；删除只删除本机正文，不会撤销云端日期登记。</p></div><div className="mt-5 flex flex-wrap items-end gap-3"><label className="grid gap-1 text-sm">复盘日期<input type="date" value={date} onChange={e=>{chooseDate(e.target.value);const d=new Date(`${e.target.value}T12:00:00`);if(!Number.isNaN(d.getTime()))setMonth(new Date(d.getFullYear(),d.getMonth(),1))}} className="rounded-lg border bg-background px-3 py-2"/></label><button onClick={()=>toggleCloud('checkin',date,selectedCheckin)} disabled={busy||!date} className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50">{selectedCheckin?'撤销云端日期登记':'登记这天已复盘'}</button><span className="text-xs text-muted-foreground">登记只上传成员 ID 和日期</span></div><label className="mt-5 block text-sm font-medium">复盘正文<textarea ref={bodyRef} value={body} onChange={e=>setBody(e.target.value)} onPaste={e=>{const files=[...e.clipboardData.items].filter(item=>item.kind==='file'&&item.type.startsWith('image/')).map(item=>item.getAsFile()).filter(Boolean);if(files.length){e.preventDefault();addImages(files,e.currentTarget.selectionStart,e.currentTarget.selectionEnd)}}} onDrop={e=>{const files=[...e.dataTransfer.files].filter(file=>file.type.startsWith('image/'));if(files.length){e.preventDefault();addImages(files,e.currentTarget.selectionStart,e.currentTarget.selectionEnd)}}} placeholder="粘贴或撰写复盘，可直接粘贴截图。正文和图片不会发送到云端。" className="mt-2 min-h-48 w-full rounded-lg border bg-background p-3 text-sm outline-none focus:ring-2 focus:ring-primary"/></label><div className="mt-2 flex flex-wrap items-center gap-3"><label className="cursor-pointer rounded-lg border px-3 py-1.5 text-xs hover:bg-muted">添加图片<input type="file" accept="image/*" multiple className="sr-only" onChange={e=>{addImages(e.target.files,bodyRef.current?.selectionStart??body.length,bodyRef.current?.selectionEnd??body.length);e.target.value=''}}/></label><span className="text-xs text-muted-foreground">图片保存在本机浏览器；有图片时导出 ZIP，内含 MD 和图片。</span></div>{imageIds(body).length>0&&<div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">{imageIds(body).map(id=><ReviewImagePreview key={id} memberId={myId} id={id}/>)}</div>}<div className="mt-3 flex flex-wrap gap-2"><button onClick={saveLocal} className="rounded-lg border px-4 py-2 text-sm hover:bg-muted">{local[date]?'保存修改到本机':'保存到本机浏览器'}</button><button onClick={exportOne} className="rounded-lg border px-4 py-2 text-sm hover:bg-muted">导出当前日期 MD</button></div>
    <div className="mt-7 border-t pt-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="text-sm font-semibold">本机已保存 · {localDates.length} 条</h3><p className="text-xs text-muted-foreground">勾选本次要合并导出的复盘。</p></div><div className="flex gap-2"><button onClick={()=>setSelected(localDates)} className="rounded-lg border px-3 py-2 text-xs hover:bg-muted">全选</button><button onClick={()=>setSelected([])} className="rounded-lg border px-3 py-2 text-xs hover:bg-muted">清空</button><button onClick={exportSelected} className="inline-flex items-center gap-1 rounded-lg border px-3 py-2 text-xs hover:bg-muted"><Download size={14}/>导出所选 MD</button></div></div><div className="mt-3 divide-y rounded-lg border">{localDates.length?localDates.map(d=><div key={d} className="flex items-center gap-3 px-3 py-2.5 text-sm"><input type="checkbox" checked={selected.includes(d)} onChange={e=>setSelected(v=>e.target.checked?[...v,d]:v.filter(x=>x!==d))} aria-label={`选择 ${d} 的复盘`}/><button onClick={()=>{chooseDate(d);const x=new Date(`${d}T12:00:00`);setMonth(new Date(x.getFullYear(),x.getMonth(),1))}} className="flex-1 text-left hover:underline">{d}</button>{deletePendingDate===d?<div className="flex items-center gap-1.5"><span className="text-xs text-destructive">确定删除本机正文？</span><button type="button" onClick={()=>deleteLocal(d)} className="rounded border border-destructive/30 px-2 py-1 text-xs text-destructive hover:bg-destructive/10">确认删除</button><button type="button" onClick={()=>setDeletePendingDate(null)} className="rounded border px-2 py-1 text-xs hover:bg-muted">取消</button></div>:<button type="button" onClick={()=>setDeletePendingDate(d)} aria-label={`删除 ${d} 的本机复盘`} className="rounded px-2 py-1 text-xs text-destructive hover:bg-destructive/10">删除</button>}</div>):<p className="px-3 py-4 text-xs text-muted-foreground">当前浏览器还没有保存复盘。</p>}</div></div></section>}
    {status&&<p role="status" className="text-sm text-muted-foreground">{status}</p>}
  </main>;
}
