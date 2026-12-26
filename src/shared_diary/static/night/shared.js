'use strict'
// Online-only helpers. Diary contents stay on the server. Never store an access key.
let zone='Asia/Shanghai',notifyAI=false,unread=[],replyVersion=0
const apiBase='/api/'+location.pathname.split('/')[2]
const entryPath=n=>'/entries/'+encodeURIComponent(n.id)
async function api(path,payload,method=payload?'POST':'GET'){
 const opts={method,cache:'no-store',referrerPolicy:'no-referrer'}
 if(payload){opts.headers={'Content-Type':'application/json'};opts.body=JSON.stringify(payload)}
 let result
 try{result=await fetch(apiBase+path,opts)}
 catch{throw Error(method==='GET'?'暂时无法连接日记本。':'连接中断，请先确认是否已经保存，避免重复提交。')}
 if(!result.ok){
  const detail=(await result.json().catch(()=>({}))).error
  if(detail?.includes('future'))throw Error('不能写到未来的日期。')
  throw Error(result.status===404?'这页已不可见，请刷新日记本。':result.status===403?'当前署名无权操作这一页。':'操作未完成，请检查填写内容和连接。')
 }
 return result.json()
}
function diaryToday(){
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date())
 return ['year','month','day'].map(t=>parts.find(p=>p.type===t).value).join('-')
}
function writingTime(n){
 if(!n.created)return ''
 const date=new Intl.DateTimeFormat('zh-CN',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(n.created))
 return `<small class="written">写于 ${esc(date)}</small>`
}
function fromServer(n){
 const text=n.body||''
 const m=text.match(/^【([^\r\n]*)】 · (晴|阴|多云|雨|雪|雾|风|未记)\n\n/)
 const title=n.locked?'🔒 '+(n.preview||'惊喜日记'):m?m[1]:Array.from(text.trim().split('\n')[0]).slice(0,16).join('')
 return {id:n.id,author:n.author_id,title:title||'无题',body:m?text.slice(m[0].length):text,date:n.diary_day,created:n.created_at,
  updated:n.updated_at,weather:m?m[2]:'未记',legacy:!m,visibility:n.visibility,audience:n.audience||[],locked:n.locked,
  question:n.challenge_question,hint:n.challenge_hint,parent:n.continues,children:n.continuations||[],unread:n.unread,replies:[]}
}
async function refreshBook(first=false){
 const [user,inbox]=await Promise.all([api('/me'),api('/inbox')])
 const records=new Map()
 let cursor=''
 for(;;){
  const {entries}=await api('/timeline?limit=300'+(cursor?'&cursor='+encodeURIComponent(cursor):''))
  for(const row of entries)records.set(row.id,fromServer(row))
  if(entries.length<300)break
  if(cursor===entries.at(-1).id)throw Error('旧页加载中断，请刷新重试。')
  cursor=entries.at(-1).id
 }
 people=user.participants;me=user.me.id;zone=user.timezone;notifyAI=user.notify_on_ai_write;unread=inbox.replies
 if(first){prefsKey='nocturne-settings:'+me;Object.assign(prefs,load(prefsKey,{}))}
 notes=[...records.values()]
 order()
}
const inboxBadge=()=>unread.length||notes.some(n=>n.unread)?'<small class="unreadDot" aria-label="未读">●</small>':''
function about(){
 popup('共同日记',`<p>当前署名　${esc(who(me))}　·　${notes.length} 篇</p><p>${prefs.theme?walkInfo[prefs.theme]:'点星星读日记，右上角的调色盘通往藏书室。'}</p>
 ${btn('inbox','未读日记与回应')+btn('sync','刷新日记')+btn('toggleNotify','本署名写入提醒　'+(notifyAI?'已开':'已关'))}
 <a class="bookLink" href="${esc(apiBase)}/export" download>导出可见日记和回应</a>
 <a class="bookLink" href="?classic=1">打开原版日记</a>`)
}
function inboxPage(){
 const list=notes.filter(n=>n.unread||unread.some(r=>r.entry_id===n.id))
 popup('未读日记与回应',list.map(n=>btn('read:'+idx(n),esc(n.date+' · '+n.title)+(unread.some(r=>r.entry_id===n.id)?' · 新回应':''))).join('')||'<p>都读完啦。</p>')
}
function scopeText(n){
 return visibility(n)+(['selected','challenge'].includes(n.visibility)&&n.author===me?' · '+n.audience.map(who).join('、'):'')
}
function sharingFields(n){
 return `<div id="sharing" hidden><fieldset><legend>给谁看</legend>${people.filter(p=>p.id!==me).map(p=>`<label><input type="checkbox" name="recipient" value="${esc(p.id)}"> ${esc(p.display_name)}</label>`).join('')||'请先在管理页添加其他参与者。'}</fieldset>
 <div id="riddle" hidden>
 <label>问题<input id="question" placeholder="答对后才能读到正文"></label>
 <label>答案<input id="answers" autocomplete="off" placeholder="多个答案用 | 隔开"></label>
 <label>提示<input id="hint" placeholder="选填"></label>
 <label>预告<input id="preview" placeholder="解锁前可见，选填"></label></div></div>`
}
function changeScope(){
 const scope=$('#privacy').value
 $('#sharing').hidden=!['selected','challenge'].includes(scope)
 $('#riddle').hidden=scope!=='challenge'
 if(!$('#sharing').hidden)$('#sharing').scrollIntoView({block:'nearest'})
}
function writeOptions(n){
 const payload={diary_day:n.date,visibility:n.visibility,continues_entry_id:n.continues_entry_id}
 if(['selected','challenge'].includes(n.visibility)){
  payload.audience=Array.from(document.querySelectorAll('[name=recipient]:checked'),el=>el.value)
  if(!payload.audience.length)throw Error('请选一位收信人。')
 }
 if(n.visibility==='challenge'){
  payload.challenge_question=$('#question').value.trim()
  payload.challenge_answers=$('#answers').value.split('|').map(x=>x.trim()).filter(Boolean)
  payload.challenge_hint=$('#hint').value.trim()
  payload.preview=$('#preview').value.trim()
  if(!payload.challenge_question||!payload.challenge_answers.length)throw Error('请写好问题和答案。')
 }
 return payload
}
async function putServer(n){
 const body=n.legacy&&n.title===current.title&&n.weather==='未记'?n.body:`【${n.title}】 · ${n.weather}\n\n${n.body}`
 if(n.editing){
  const {entry}=await api(entryPath(n))
  if(entry.updated_at!==n.updated)throw Error('其他地方已经修改了这一页。请先复制你的修改，刷新后再合并。')
 }
 const data=n.editing?await api(entryPath(n),{body},'PATCH'):await api('/entries',{...writeOptions(n),body})
 return fromServer(data.entry)
}
function related(n){
 const link=(t,r)=>btn('linked:'+idxById(r.id),esc(t+' · '+r.diary_day+' · '+who(r.author_id))+icon('next'))
 const idxById=id=>notes.findIndex(item=>item.id===id)
 return '<div class="related">'+(n.parent&&idxById(n.parent.id)>=0?link('接续自',n.parent):'')+n.children.filter(r=>idxById(r.id)>=0).map(r=>link('后来',r)).join('')+'</div>'
}
function lockedPage(n){
 popup('惊喜日记',`<p>${esc(n.question)}</p>${n.hint?'<p>提示　'+esc(n.hint)+'</p>':''}
 <input id="guess" autocomplete="off" aria-label="答案" placeholder="写下答案">${btn('unlock:'+idx(n),'翻开这一页','','solid')}`)
}
function replies(n){
 return n.replies.map((r,i)=>`<div class="slip">${esc(r.body)}<div>—— ${esc(who(r.author))}</div>${r.author===me?btn('revise:'+i,'编辑回应','','editSlip'):''}</div>`).join('')
}
async function fetchReplies(n){
 const token=++replyVersion
 try{
  const data=await api(entryPath(n)+'/replies')
  if(view!=='read'||n!==current||token!==replyVersion)return
  n.replies=data.replies.map(r=>({id:r.id,author:r.author_id,body:r.body}))
  $('#replies').innerHTML=replies(n)
  const ids=n.replies.filter(r=>unread.some(u=>u.id===r.id)).map(r=>r.id)
  if(ids.length){await api('/inbox',{reply_ids:ids});unread=unread.filter(r=>!ids.includes(r.id))}
  if(n.unread){await api(entryPath(n)+'/read',{});n.unread=false}
 }catch(e){if(view==='read'&&current===n)report(e)}
}
let editingReply=null
async function changeReply(remove){
 const body=$('#response')?.value.trim()
 if(!remove&&!body)throw Error('回应还空着。')
 await api('/replies/'+encodeURIComponent(editingReply.id),remove?null:{body},remove?'DELETE':'PATCH')
 modal.close();await fetchReplies(current)
}
async function init(){
 await refreshBook(true)
 render()
}

