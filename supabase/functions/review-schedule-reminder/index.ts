import { createClient } from 'npm:@supabase/supabase-js@2';
const env=(key:string)=>Deno.env.get(key)||'';
const key=(()=>{try{const x=JSON.parse(env('SUPABASE_SECRET_KEYS'));return x.default||Object.values(x).find(Boolean)||env('SUPABASE_SERVICE_ROLE_KEY')}catch{return env('SUPABASE_SERVICE_ROLE_KEY')}})() as string;
const db=createClient(env('SUPABASE_URL'),key,{auth:{persistSession:false}});
const reply=(x:unknown,status=200)=>new Response(JSON.stringify(x),{status,headers:{'content-type':'application/json; charset=utf-8'}});
const shanghaiDate=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const chatName=(()=>{try{return new TextDecoder().decode(Uint8Array.from(atob(env('FEISHU_CHAT_NAME_B64')),x=>x.charCodeAt(0)))}catch{return env('FEISHU_CHAT_NAME')}})();
async function token(){const r=await fetch('https://open.feishu.cn/open-apis/auth/v3/tenant_access_token/internal',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({app_id:env('FEISHU_APP_ID'),app_secret:env('FEISHU_APP_SECRET')})});const x=await r.json();if(!r.ok||x.code!==0||!x.tenant_access_token)throw Error(`飞书授权失败：${x.msg||r.status}`);return x.tenant_access_token as string}
async function chat(t:string){if(env('FEISHU_CHAT_ID'))return env('FEISHU_CHAT_ID');if(!chatName)throw Error('未配置飞书群');let page='';do{const q=new URLSearchParams({page_size:'100'});if(page)q.set('page_token',page);const r=await fetch(`https://open.feishu.cn/open-apis/im/v1/chats?${q}`,{headers:{authorization:`Bearer ${t}`}});const x=await r.json();if(!r.ok||x.code!==0)throw Error(`读取飞书群失败：${x.msg||r.status}`);const found=(x.data?.items||[]).find((c:{name:string})=>c.name?.trim()===chatName.trim());if(found?.chat_id)return found.chat_id as string;page=x.data?.has_more?x.data?.page_token||'':''}while(page);throw Error(`找不到飞书群：${chatName}`)}
Deno.serve(async req=>{
  if(req.method!=='POST')return reply({error:'POST required'},405);
  if(!env('CRON_SECRET')||req.headers.get('x-cron-secret')!==env('CRON_SECRET'))return reply({error:'Unauthorized'},401);
  try{
    const input=await req.json().catch(()=>({}));const day=shanghaiDate();
    const [{data:planned,error:plannedError},{data:done,error:doneError}]=await Promise.all([db.from('review_schedules').select('member_id').eq('review_date',day),db.from('review_checkins').select('member_id').eq('review_date',day)]);
    if(plannedError||doneError)throw plannedError||doneError;
    const completed=new Set((done||[]).map(x=>x.member_id));const due=(planned||[]).filter(x=>!completed.has(x.member_id));
    if(!due.length)return reply({ok:true,date:day,skipped:'no_pending_schedules'});
    const ids=due.map(x=>x.member_id);
    const [{data:members,error:memberError},{data:links,error:linkError}]=await Promise.all([db.from('members').select('id,name').in('id',ids),db.from('feishu_member_links').select('member_id,feishu_open_id').in('member_id',ids)]);
    if(memberError||linkError)throw memberError||linkError;
    const people=(members||[]).map(m=>({name:m.name,openId:(links||[]).find(l=>l.member_id===m.id)?.feishu_open_id||''}));
    if(input.dryRun)return reply({ok:true,date:day,dryRun:true,people:people.map(p=>({name:p.name,hasMention:!!p.openId}))});
    if(people.some(p=>!p.openId))throw Error(`缺少飞书成员映射：${people.filter(p=>!p.openId).map(p=>p.name).join('、')}`);
    const t=await token(),chatId=await chat(t);
    const {data:existing,error:existingError}=await db.from('feishu_reminder_deliveries').select('status').eq('reminder_date',day).eq('reminder_type','review_schedule').eq('chat_id',chatId).maybeSingle();
    if(existingError)throw existingError;if(existing?.status==='sent')return reply({ok:true,date:day,skipped:'already_sent'});
    const mentions=people.map(p=>`<at id=${p.openId}></at>`).join('、');
    const card={config:{wide_screen_mode:true},header:{template:'blue',title:{tag:'plain_text',content:'今日复盘提醒'}},elements:[{tag:'markdown',content:`今天有 ${people.length} 位成员预约了写复盘：${mentions}\n\n今天是写复盘的日子，别忘记。完成后请在跟进台登记日期；Markdown 正文仍保存在自己的浏览器。`}]};
    const response=await fetch('https://open.feishu.cn/open-apis/im/v1/messages?receive_id_type=chat_id',{method:'POST',headers:{authorization:`Bearer ${t}`,'content-type':'application/json; charset=utf-8'},body:JSON.stringify({receive_id:chatId,msg_type:'interactive',content:JSON.stringify(card)})});
    const result=await response.json();if(!response.ok||result.code!==0)throw Error(`飞书发送失败：${result.msg||response.status}`);
    const {error:logError}=await db.from('feishu_reminder_deliveries').upsert({reminder_date:day,reminder_type:'review_schedule',chat_id:chatId,message_id:result.data?.message_id||null,status:'sent',summary:{members:people.map(p=>p.name),count:people.length},error_message:null,sent_at:new Date().toISOString()},{onConflict:'reminder_date,reminder_type,chat_id'});
    if(logError)throw logError;return reply({ok:true,date:day,sent:people.length});
  }catch(e){return reply({error:e instanceof Error?e.message:String(e)},500)}
});
