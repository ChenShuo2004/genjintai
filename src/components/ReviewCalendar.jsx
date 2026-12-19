import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, CalendarDays } from 'lucide-react';
import { supabase, isSupabaseConfigured } from '../supabase';

const keyFor = (memberId) => `genjintai-local-reviews-v1-${memberId}`;
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
const readLocal = (id) => { try { const x = JSON.parse(localStorage.getItem(keyFor(id)) || '{}'); return x && typeof x === 'object' ? x : {}; } catch { return {}; } };
const safeName = (s) => String(s || '').replace(/[\\/:*?"<>|]/g, '-');
const monthKey = (d) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;
const download = (name, text) => { const u = URL.createObjectURL(new Blob(['\ufeff',text], {type:'text/markdown;charset=utf-8'})); const a = document.createElement('a'); a.href=u; a.download=name; a.click(); setTimeout(()=>URL.revokeObjectURL(u),1000); };

export default function ReviewCalendar({ currentMember, members }) {
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(),d.getMonth(),1); });
  const [events, setEvents] = useState([]);
  const [local, setLocal] = useState(() => readLocal(currentMember.id));
  const [date, setDate] = useState(today);
  const [body, setBody] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const isObserver = Boolean(currentMember.isObserver);
  const year = month.getFullYear(), monthIndex = month.getMonth();
  const first = new Date(year, monthIndex, 1).getDay();
  const days = new Date(year, monthIndex + 1, 0).getDate();
  const cells = Array.from({length:Math.ceil((first+days)/7)*7},(_,i)=>i-first+1);
  const visibleEvents = useMemo(() => events.filter(e => isObserver || String(e.member_id)===String(currentMember.id)),[events,isObserver,currentMember.id]);
  const byDate = useMemo(() => { const map = new Map(); visibleEvents.forEach(e => map.set(e.review_date, [...(map.get(e.review_date)||[]), e])); return map; },[visibleEvents]);
  const localDates = Object.keys(local).sort();
  const selectedEvent = visibleEvents.some(e => e.review_date===date && String(e.member_id)===String(currentMember.id));
  const loadEvents = async () => {
    if (!isSupabaseConfigured) { setStatus('云端未配置，暂时无法登记复盘日期。'); return; }
    const from = `${monthKey(month)}-01`, to = `${monthKey(new Date(year,monthIndex+1,1))}-01`;
    let q = supabase.from('review_checkins').select('member_id,review_date,created_at').gte('review_date',from).lt('review_date',to).order('review_date');
    if (!isObserver) q = q.eq('member_id',String(currentMember.id));
    const {data,error} = await q;
    if (error) setStatus(`日历加载失败：${error.message}`); else setEvents(data||[]);
  };
  useEffect(() => { loadEvents(); }, [year,monthIndex,currentMember.id]);
  useEffect(() => { setLocal(readLocal(currentMember.id)); },[currentMember.id]);
  useEffect(() => { setBody(local[date] || ''); },[date,currentMember.id,local]);
  const saveLocal = () => {
    if (!body.trim()) { setStatus('请先粘贴复盘正文。'); return; }
    const next = {...local,[date]:body};
    try { localStorage.setItem(keyFor(currentMember.id),JSON.stringify(next)); setLocal(next); setStatus('正文已保存在当前浏览器。'); }
    catch { setStatus('本机保存失败，请直接导出 Markdown 备份。'); }
  };
  const exportOne = () => { const text=body.trim(); if (!text) { setStatus('请先粘贴复盘正文。'); return; } download(`四天复盘_${safeName(currentMember.name)}_${date}.md`,`# 四天复盘｜${currentMember.name}｜${date}\n\n${text}\n`); };
  const exportAll = () => { if (!localDates.length) { setStatus('当前浏览器还没有保存的复盘。'); return; } download(`四天复盘汇总_${safeName(currentMember.name)}.md`, `# 四天复盘汇总｜${currentMember.name}\n\n`+localDates.map(d=>`## ${d}\n\n${local[d].trim()}\n`).join('\n---\n\n')); };
  const checkin = async () => {
    if (!isSupabaseConfigured) { setStatus('云端未配置，无法登记。'); return; }
    setBusy(true);
    const {error} = await supabase.rpc('set_review_checkin',{p_member_id:String(currentMember.id),p_review_date:date,p_remove:selectedEvent});
    setBusy(false);
    if (error) { setStatus(`登记失败：${error.message}`); return; }
    setStatus(selectedEvent?'已撤销这天的登记。':'已在云端登记这天的复盘。');
    await loadEvents();
  };
  const shift = n => setMonth(new Date(year,monthIndex+n,1));
  const countFor = m => visibleEvents.filter(e=>String(e.member_id)===String(m.id)).length;
  return <main className="mx-auto max-w-7xl space-y-5 px-4 py-6 pb-24 sm:px-6 lg:px-8">
    <div className="flex flex-wrap items-end justify-between gap-4"><div><div className="flex items-center gap-2 text-sm text-muted-foreground"><CalendarDays size={16}/> 四天复盘</div><h1 className="mt-1 text-3xl font-semibold tracking-tight">{year} 年 {monthIndex+1} 月</h1><p className="mt-1 text-sm text-muted-foreground">{isObserver?'查看团队登记日期和复盘频率。这里不保存正文。':'只把复盘日期登记到云端；正文留在当前浏览器。'}</p></div><div className="flex items-center gap-2"><button className="rounded-lg border px-3 py-2 text-sm hover:bg-muted" onClick={()=>shift(-1)} aria-label="上个月"><ChevronLeft size={17}/></button><button className="rounded-lg border px-3 py-2 text-sm hover:bg-muted" onClick={()=>setMonth(new Date(new Date().getFullYear(),new Date().getMonth(),1))}>今天</button><button className="rounded-lg border px-3 py-2 text-sm hover:bg-muted" onClick={()=>shift(1)} aria-label="下个月"><ChevronRight size={17}/></button></div></div>
    <div className="grid gap-5 xl:grid-cols-[220px_minmax(0,1fr)]"><aside className="rounded-xl border bg-background p-4"><h2 className="text-sm font-semibold">成员颜色 · 本月次数</h2><div className="mt-4 space-y-3">{(isObserver?members:[currentMember]).map(m=><div key={m.id} className="flex items-center justify-between gap-2 text-sm"><span className="flex items-center gap-2"><i className="size-2.5 rounded-full" style={{background:m.color}}/>{m.name}</span><span className="tabular-nums text-muted-foreground">{countFor(m)}</span></div>)}</div><p className="mt-6 border-t pt-4 text-xs leading-5 text-muted-foreground">彩色标记只表示当天登记过复盘，不代表正文已上传或已被阅读。</p></aside>
    <div className="overflow-hidden rounded-xl border bg-background"><div className="grid grid-cols-7 border-b bg-muted/30 text-center text-xs text-muted-foreground">{['周日','周一','周二','周三','周四','周五','周六'].map(x=><div className="py-3" key={x}>{x}</div>)}</div><div className="grid grid-cols-7">{cells.map((day,i)=>{const valid=day>0&&day<=days;const d=valid?`${monthKey(month)}-${String(day).padStart(2,'0')}`:'';const es=byDate.get(d)||[];return <button key={i} type="button" disabled={!valid} onClick={()=>setDate(d)} className={`min-h-24 border-r border-b p-2 text-left align-top transition-colors sm:min-h-28 ${valid?'hover:bg-muted/40':'bg-muted/15'} ${date===d?'bg-primary/5 ring-1 ring-inset ring-primary/50':''}`}><span className={`inline-grid size-6 place-items-center rounded-full text-xs ${d===today()?'bg-primary text-primary-foreground':''}`}>{valid?day:''}</span><div className="mt-1 space-y-1">{es.map(e=>{const m=members.find(x=>String(x.id)===String(e.member_id))||currentMember;return <div key={e.member_id} className="truncate rounded px-1.5 py-0.5 text-[11px] font-medium" style={{background:`${m.color}20`,color:m.color,borderLeft:`3px solid ${m.color}`}}>{m.name} · 已复盘</div>})}</div></button>})}</div></div></div>
    {!isObserver&&<section className="rounded-xl border bg-background p-5 sm:p-6"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-semibold">我的复盘</h2><p className="text-xs text-muted-foreground">Markdown 仅保存在这台设备的当前浏览器，请自行导出备份。</p></div><button onClick={exportAll} className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm hover:bg-muted"><Download size={15}/>导出本机全部 MD</button></div><div className="mt-5 flex flex-wrap items-end gap-3"><label className="grid gap-1 text-sm">复盘日期<input type="date" value={date} onChange={e=>{setDate(e.target.value);const d=new Date(`${e.target.value}T12:00:00`);if(!Number.isNaN(d.getTime()))setMonth(new Date(d.getFullYear(),d.getMonth(),1));}} className="rounded-lg border bg-background px-3 py-2"/></label><button onClick={checkin} disabled={busy||!date} className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50">{selectedEvent?'撤销云端日期登记':'登记这天已复盘'}</button><span className="text-xs text-muted-foreground">登记只上传成员 ID 和日期</span></div><label className="mt-5 block text-sm font-medium">复盘正文<textarea value={body} onChange={e=>setBody(e.target.value)} placeholder="粘贴或撰写复盘。正文不会发送到云端。" className="mt-2 min-h-48 w-full rounded-lg border bg-background p-3 text-sm outline-none focus:ring-2 focus:ring-primary"/></label><div className="mt-3 flex flex-wrap gap-2"><button onClick={saveLocal} className="rounded-lg border px-4 py-2 text-sm hover:bg-muted">保存到本机浏览器</button><button onClick={exportOne} className="rounded-lg border px-4 py-2 text-sm hover:bg-muted">导出当天 MD</button></div>{localDates.length>0&&<p className="mt-4 text-xs text-muted-foreground">本机已存 {localDates.length} 天：{localDates.join('、')}</p>}</section>}
    {status&&<p role="status" className="text-sm text-muted-foreground">{status}</p>}
  </main>;
}
