import { createClient } from 'npm:@supabase/supabase-js@2';
const env=(key:string)=>Deno.env.get(key)||'';
const key=(()=>{try{const x=JSON.parse(env('SUPABASE_SECRET_KEYS'));return x.default||Object.values(x).find(Boolean)||env('SUPABASE_SERVICE_ROLE_KEY')}catch{return env('SUPABASE_SERVICE_ROLE_KEY')}})() as string;
const db=createClient(env('SUPABASE_URL'),key,{auth:{persistSession:false}});
const reply=(x:unknown,status=200)=>new Response(JSON.stringify(x),{status,headers:{'content-type':'application/json; charset=utf-8'}});
const shanghaiDate=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const chatName=(()=>{try{return new TextDecoder().decode(Uint8Array.from(atob(env('FEISHU_CHAT_NAME_B64')),x=>x.charCodeAt(0)))}catch{return env('FEISHU_CHAT_NAME')}})();
async function token(){const r=await fetch('https://open.feishu.cn/open-apis/auth/v3/tenant_access_token/internal',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({app_id:env('FEISHU_APP_ID'),app_secret:env('FEISHU_APP_SECRET')})});const x=await r.json();if(!r.ok||x.code!==0||!x.tenant_access_token)throw Error(`飞书授权失败：${x.msg||r.status}`);return x.tenant_access_token as string}
async function chat(t:string){if(env('FEISHU_CHAT_ID'))return env('FEISHU_CHAT_ID');if(!chatName)throw Error('未配置飞书群');let page='';do{const q=new URLSearchParams({page_size:'100'});if(page)q.set('page_token',page);const r=await fetch(`https://open.feishu.cn/open-apis/im/v1/chats?${q}`,{headers:{authorization:`Bearer ${t}`}});const x=await r.json();if(!r.ok||x.code!==0)throw Error(`读取飞书群失败：${x.msg||r.status}`);const found=(x.data?.items||[]).find((c:{name:string})=>c.name?.trim()===chatName.trim());if(found?.chat_id)return found.chat_id as string;page=x.data?.has_more?x.data?.page_token||'':''}while(page);throw Error(`找不到飞书群：${chatName}`)}
type Batch={id:string;member_id:string;batch_no:number;review_dates:string[];created_at:string;sent_at:string|null};
type Schedule={member_id:string;review_date:string};
Deno.serve(async req=>{
  if(req.method!=='POST')return reply({error:'POST required'},405);
  if(!env('CRON_SECRET')||req.headers.get('x-cron-secret')!==env('CRON_SECRET'))return reply({error:'Unauthorized'},401);
  let messageKey='';
  try{
    const input=await req.json().catch(()=>({}));
    if(input.mode==='test'){
      const memberId=String(input.memberId||'');
      if(!memberId)return reply({error:'memberId required'},400);
      const [{data:member,error:memberError},{data:link,error:linkError}]=await Promise.all([
        db.from('members').select('id,name').eq('id',memberId).maybeSingle(),
        db.from('feishu_member_links').select('feishu_open_id').eq('member_id',memberId).maybeSingle(),
      ]);
      if(memberError||linkError)throw memberError||linkError;
      if(!member||!link?.feishu_open_id)return reply({error:'Member or Feishu mention not found'},404);
      messageKey=`test:${shanghaiDate()}:${memberId}`;
      const {data:prior}=await db.from('review_md_reminder_deliveries').select('status').eq('message_key',messageKey).maybeSingle();
      if(prior?.status==='sent')return reply({ok:true,skipped:'already_sent'});
      const card={config:{wide_screen_mode:true},header:{template:'blue',title:{tag:'plain_text',content:'今日 MD 打包提醒 · 测试'}},elements:[{tag:'markdown',content:`今天是 <at id=${link.feishu_open_id}></at> 打包 MD 文档的日子，记得打包！\n\n请把四次复盘整理成一份 MD 发给思考中。\n\n本条为测试提醒，不计入实际四次一包的统计。`}]};
      const t=await token(),chatId=await chat(t);
      const response=await fetch('https://open.feishu.cn/open-apis/im/v1/messages?receive_id_type=chat_id',{method:'POST',headers:{authorization:`Bearer ${t}`,'content-type':'application/json; charset=utf-8'},body:JSON.stringify({receive_id:chatId,msg_type:'interactive',content:JSON.stringify(card)})});
      const result=await response.json();if(!response.ok||result.code!==0)throw Error(`飞书发送失败：${result.msg||response.status}`);
      const {error:logError}=await db.from('review_md_reminder_deliveries').upsert({message_key:messageKey,status:'sent',message_id:result.data?.message_id||null,summary:{mode:'test',memberId,name:member.name,date:shanghaiDate()},sent_at:new Date().toISOString()},{onConflict:'message_key'});
      if(logError)throw logError;
      return reply({ok:true,mode:'test',member:member.name,messageId:result.data?.message_id||null});
    }
    const day=input.dryRun&&/^\d{4}-\d{2}-\d{2}$/.test(input.asOfDate||'')?input.asOfDate:shanghaiDate();
    const mode=input.mode==='late'?'late':input.mode==='legacy_kickoff'?'legacy_kickoff':'daily';
    const [{data:scheduled,error:scheduleError},{data:allBatches,error:batchError},{data:todaySchedules,error:todayError},{data:todayCheckins,error:checkinError},{data:team,error:teamError},{data:legacyDoneRows,error:legacyError}]=await Promise.all([
      db.from('review_schedules').select('member_id,review_date').gte('review_date','2026-12-20').lte('review_date',day).order('review_date'),
      db.from('review_md_batches').select('id,member_id,batch_no,review_dates,created_at,sent_at').order('created_at'),
      db.from('review_schedules').select('member_id').eq('review_date',day),
      db.from('review_checkins').select('member_id').eq('review_date',day),
      db.from('members').select('id,name').eq('is_active',true).eq('role','member'),
      db.from('review_legacy_pack_status').select('member_id'),
    ]);
    if(scheduleError||batchError||todayError||checkinError||teamError||legacyError)throw scheduleError||batchError||todayError||checkinError||teamError||legacyError;
    const doneLegacy=new Set((legacyDoneRows||[]).map(x=>x.member_id));
    const legacyPending=mode==='late'?[]:(team||[]).filter(m=>!doneLegacy.has(m.id)).map(m=>m.id);
    const checkedToday=new Set((todayCheckins||[]).map(c=>c.member_id));
    const writingDue=[...new Set((todaySchedules||[]).map(s=>s.member_id))].filter(id=>!checkedToday.has(id));
    const existing=(allBatches||[]) as Batch[];
    const ids=[...new Set((scheduled||[]).map((s:Schedule)=>s.member_id))];
    const newlyDue:Array<{member_id:string;batch_no:number;review_dates:string[]}>=[];
    for(const id of ids){
      const prior=existing.filter(b=>b.member_id===id);
      const used=new Set(prior.flatMap(b=>b.review_dates));
      const available=(scheduled||[]).filter((s:Schedule)=>s.member_id===id&&!used.has(s.review_date)).map((s:Schedule)=>s.review_date);
      let nextNo=Math.max(0,...prior.map(b=>b.batch_no))+1;
      for(let offset=0;offset+4<=available.length;offset+=4){
        const dates=available.slice(offset,offset+4);
        newlyDue.push({member_id:id,batch_no:nextNo++,review_dates:dates});
      }
    }
    if(input.dryRun)return reply({ok:true,dryRun:true,date:day,writingDue,legacyPending,newlyDue,pending:existing.filter(b=>!b.sent_at).map(b=>({memberId:b.member_id,batchNo:b.batch_no,dates:b.review_dates}))});
    const newIds:string[]=[];
    for(const due of mode==='legacy_kickoff'?[]:newlyDue){
      const {data,error}=await db.from('review_md_batches').insert(due).select('id,member_id,batch_no,review_dates,created_at,sent_at').single();
      if(error)throw error;existing.push(data as Batch);newIds.push(data.id);
    }
    const pending=existing.filter(b=>!b.sent_at&&(mode==='daily'||(mode==='late'&&newIds.includes(b.id))));
    messageKey=mode==='late'?`late:${newIds.join(',')}`:mode==='legacy_kickoff'?`legacy-kickoff:${day}`:`daily:${day}`;
    if(!pending.length&&(mode==='late'||!writingDue.length)&&!legacyPending.length)return reply({ok:true,date:day,skipped:'no_reminders_due'});
    const {data:delivered,error:deliveredError}=await db.from('review_md_reminder_deliveries').select('status').eq('message_key',messageKey).maybeSingle();
    if(deliveredError)throw deliveredError;if(delivered?.status==='sent')return reply({ok:true,date:day,skipped:'already_sent'});
    const peopleIds=[...new Set([...pending.map(b=>b.member_id),...(mode==='legacy_kickoff'?[]:writingDue),...legacyPending])];
    const [{data:members,error:memberError},{data:links,error:linkError}]=await Promise.all([
      db.from('members').select('id,name').in('id',peopleIds),
      db.from('feishu_member_links').select('member_id,feishu_open_id').in('member_id',peopleIds),
    ]);
    if(memberError||linkError)throw memberError||linkError;
    const people=peopleIds.map(id=>({id,name:(members||[]).find(m=>m.id===id)?.name||id,openId:(links||[]).find(l=>l.member_id===id)?.feishu_open_id||''}));
    if(people.some(p=>!p.openId))throw Error(`缺少飞书成员映射：${people.filter(p=>!p.openId).map(p=>p.name).join('、')}`);
    const mention=(id:string)=>`<at id=${people.find(p=>p.id===id)?.openId}></at>`;
    const todayDue=pending.filter(b=>b.review_dates[3]===day);
    const overdue=pending.filter(b=>b.review_dates[3]<day);
    const lines=[
      ...(legacyPending.length?[`**历史复盘一次性打包**：${legacyPending.map(mention).join('、')}。请把过去的复盘全部整理成 MD，发给思考中，并在跟进台点「我已打包并发送给思考中」。`]:[]),
      ...(mode!=='legacy_kickoff'&&writingDue.length?[`**今天写复盘**：${writingDue.map(mention).join('、')}。今天是预约的复盘日，记得写；正文仍留在自己的浏览器。`]:[]),
      ...todayDue.map(b=>`• 今天是 ${mention(b.member_id)} 打包 MD 文档的日子，记得打包！第 ${b.batch_no} 包四次复盘：${b.review_dates.join('、')}。`),
      ...overdue.map(b=>`• ${mention(b.member_id)} 的第 ${b.batch_no} 包 MD 还未标记已发送（${b.review_dates[0]} 至 ${b.review_dates[3]}）。`),
    ];
    const content=`${lines.join('\n\n')}${pending.length?'\n\n请把对应四次复盘导出成 MD 发给思考中，完成后在跟进台点「我已发送给思考中」。':''}\n\n跟进台只保存日期与发送状态，不保存复盘正文。`;
    const card={config:{wide_screen_mode:true},header:{template:'blue',title:{tag:'plain_text',content:mode==='legacy_kickoff'?'历史复盘打包提醒':'今日复盘与 MD 打包提醒'}},elements:[{tag:'markdown',content}]};
    const t=await token(),chatId=await chat(t);
    const response=await fetch('https://open.feishu.cn/open-apis/im/v1/messages?receive_id_type=chat_id',{method:'POST',headers:{authorization:`Bearer ${t}`,'content-type':'application/json; charset=utf-8'},body:JSON.stringify({receive_id:chatId,msg_type:'interactive',content:JSON.stringify(card)})});
    const result=await response.json();if(!response.ok||result.code!==0)throw Error(`飞书发送失败：${result.msg||response.status}`);
    const {error:logError}=await db.from('review_md_reminder_deliveries').upsert({message_key:messageKey,status:'sent',message_id:result.data?.message_id||null,summary:{date:day,writingDue,legacyPending,batchIds:pending.map(b=>b.id),newlyDue:newlyDue.length,members:people.map(p=>p.name)},sent_at:new Date().toISOString()},{onConflict:'message_key'});
    if(logError)throw logError;return reply({ok:true,date:day,writingReminded:writingDue.length,legacyReminded:legacyPending.length,mdReminded:pending.length,newlyDue:newlyDue.length});
  }catch(e){
    if(messageKey)await db.from('review_md_reminder_deliveries').upsert({message_key:messageKey,status:'failed',summary:{},sent_at:new Date().toISOString()},{onConflict:'message_key'});
    return reply({error:e instanceof Error?e.message:String(e)},500);
  }
});
