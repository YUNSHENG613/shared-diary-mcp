
let marksOnly=false,actor='',seaActor='',seaPage=0
const visible=()=>notes
const filtered=()=>visible().filter(n=>(!actor||actor===n.author)&&(!marksOnly||prefs.marks.includes(n.id))&&(!query||[n.title,n.body,who(n.author),n.date].join(' ').toLowerCase().includes(query.toLowerCase())))
function timeline(){
 const list=filtered(), monthly=list.filter(n=>n.date.startsWith(month))
 const [y,m]=month.split('-')
 return bar(labels()[0],btn('search',icon('search'),'搜索与筛选'))+
 `<div class="tabs">${[labels()[1],'列表','日历'].map((t,i)=>btn('tab:'+i,t,'',i===mode?'active':'')).join('')}</div>
 ${query||actor||marksOnly?btn('reset','清除筛选　×','','reset'):''}
 ${mode===1?'':`<div class="month">${btn('prev',icon('back'),'上个月')}${btn('choose',y+' 年 '+m+' 月','选择月份')}${btn('next',icon('next'),'下个月')}</div>`}
 ${mode===0?trail(monthly):mode===1?listView(list):calendar(monthly,+y,+m)}
 ${diam}`
}
const nothing=()=>`<div class="empty"><p>这一页还没有${edition()?"日记":"星星"}。</p>${btn('new',icon('pen')+'写一篇日记')}${btn('tab:1','查看全部月份')}</div>`
function trail(list){
 const rows=list.map((n,i)=>`<div class="orbit ${i%2?'right':''} ${starColor(n)}">
 <svg viewBox="0 0 100 100" preserveAspectRatio="none"><path vector-effect="non-scaling-stroke" d="M50 0Q43 25 43 50T50 100"/></svg>
 ${btn('read:'+idx(n),`<small>${n.date.slice(5).replace('-','.')} · ${esc(who(n.author))}</small><span>${esc(n.title)}</span><b></b>`)}
 ${edition()?motif(i,'trailArt'):i===0?art('track',611,337,245,154,'planet'):i===1?art('track',77,715,258,127,'fall'):i===2?art('track',661,909,185,155,'cluster'):i===3?art('track',27,1240,208,208,'luna'):''}</div>`).join('')
 return `<section class="trail">${rows||nothing()}</section>`+(edition()?'':art('track',1,1485,861,254,'ridge'))
}
function listView(list){
 return `<section class="list">${list.map(n=>btn('read:'+idx(n),`<small>${esc(n.date)} · ${esc(who(n.author))} ${prefs.marks.includes(n.id)?(edition()?'◆':'✦'):''}</small><span>${esc(n.title)}</span>`,'',starColor(n))).join('')||'<p class="empty">没有符合条件的日记。</p>'}</section>`
}
function calendar(list,y,m){
 const starts=new Date(y,m-1,1).getDay(),end=new Date(y,m,0).getDate()
 let out='<div class="calendar">'+'日一二三四五六'.split('').map(x=>'<small>'+x+'</small>').join('')+'<span></span>'.repeat(starts)
 for(let i=1;i<=end;i++){
  const d=month+'-'+pad(i)
  out+=btn('day:'+d,i+(list.some(x=>x.date===d)?(edition()?'<i>●</i>':'<i>✦</i>'):''),d,d===chosenDay?'chosen':'')
 }
 return out+'</div>'+(chosenDay&&!list.some(x=>x.date===chosenDay)?btn('writeDay',icon('pen')+'在这天落笔','','respond'):listView(list.filter(n=>!chosenDay||n.date===chosenDay)))
}
function cosmos(){return visible().filter(n=>!n.locked&&(!year||n.date.startsWith(year))&&(!seaActor||n.author===seaActor))}
function sea(){
 const pool=cosmos()
 if(prefs.theme)return wander(pool)
 const start=seaPage*9
 const stars=pool.slice(start,start+9)
 let n=stars.find(x=>x.id===star)||stars[0]
 star=n?.id
 const coords=[[51,53],[21,33],[78,31],[20,78],[81,73],[54,27],[45,83],[88,50],[9,54]]
 return bar('星海',btn('filter',icon('filter'),'筛选星星'))+
 `<div class="filters">${btn('years',(year||'全部年份')+icon('down'))+btn('actors',(seaActor?esc(who(seaActor)):'所有人')+icon('down'))}</div>
 <section class="sky">${stars.map((v,i)=>starBtn(v,i,...coords[i],v===n)).join('')}
 ${n?btn('read:'+idx(n),'<small>'+n.date.replaceAll('-','.')+'</small><span>'+esc(n.title)+'</span>','','caption '+(coords[stars.indexOf(n)][1]<40?'lower':'')):'<p>这里还没有星星</p>'}</section>
 <div class="water">${pool.length>9?btn('galaxy','换一片星空　'+(seaPage+1)+' / '+Math.ceil(pool.length/9)):''}${pool.length?btn('random',icon('roam')+'随机漫游','','random'):btn('all','取消筛选')}</div>${diam}`
}
function browse(){
 month=visible()[0]?.date.slice(0,7)||diaryToday().slice(0,7);mode=0;query='';actor='';marksOnly=false;chosenDay='';go('history')
}
function showNote(n){
 if(!n)return
 if(n.locked){lockedPage(n);return}
 current=n;go('read')
}
function settings(){
 popup('字体与字号',`<label>正文字体<select id="face">${options(faces.map((v,i)=>[i,v]),prefs.font)}</select></label>
 <label>字号 <span id="sizeVal">${prefs.size}</span> px <input type="range" min="16" max="26" id="size" value="${prefs.size}"></label>
 <p id="sample">月光照在书页上，像一封迟到的信。</p>${btn('styleSave','确定','','solid')}`);sample()
}
function sample(){
 $('#sizeVal').textContent=$('#size').value
 $('#sample').style.fontFamily=['var(--serif)','wen','lai'][$('#face').value]
 $('#sample').style.fontSize=$('#size').value+'px'
}
function skyFilter(){
 popup(prefs.theme?'筛选日记':'筛选星星',`<label>年份<select id="year">${options([['','全部年份'],...Array.from(new Set(visible().map(n=>n.date.slice(0,4)))).map(y=>[y,y])],year)}</select></label>
 <label>署名<select id="skyAuthor">${options([['','所有人'],...peopleOpts()],seaActor)}</select></label>${btn('applySky','查看'+walkTitle[prefs.theme],'','solid')}`)
}
function savePrefs(){store(prefsKey,prefs);personalize()}
function imageFile(f){
 return new Promise((resolve,reject)=>{
  if(!f||f.size>1400000||!['image/jpeg','image/webp','image/png'].includes(f.type))return reject(Error('请选择 1.4 MB 以内的 JPG、PNG 或 WebP 图片。'))
  const r=new FileReader()
  r.onload=async()=>{try{const im=new Image();im.src=r.result;await im.decode();resolve(im.src)}catch{reject(Error('这张图片打不开，请换一张。'))}}
  r.onerror=()=>reject(Error('图片读取失败'));r.readAsDataURL(f)
 })
}
async function commit(){
 gather()
 if(!draft.body.trim())throw Error('写下几句话再保存吧。')
 if($('#date')&&!$('#date').value)throw Error('请选择日期。')
 const n={...draft,title:draft.title.trim()||Array.from(draft.body.trim().split('\n')[0]).slice(0,13).join('')}
 const changed=await putServer(n)
 const next=[changed,...notes.filter(v=>v.id!==changed.id)]
 if(changed.parent){
  const parent=next.find(v=>v.id===changed.parent.id)
  if(parent&&!parent.children.some(r=>r.id===changed.id))parent.children.push({id:changed.id,author_id:changed.author,diary_day:changed.date})
 }
 notes=next;order();current=changed;month=changed.date.slice(0,7);chosenDay='';draft=null
 if(n.editing&&stack.at(-1)?.[0]==='read')stack.pop()
 view='read';render();notify('已写入共同日记')
}
async function respond(){
 const body=$('#response').value.trim()
 if(!body)throw Error('回应还空着。')
 await api(entryPath(current)+'/replies',{body})
 modal.close()
 await fetchReplies(current)
 $('.respond')?.scrollIntoView({block:'end',behavior:'smooth'})
}
async function act(action){
 const [a,v]=action.split(':'),n=notes[Number(v)]
 switch(a){
 case 'about':about();break
 case 'sync':await refreshBook();render();notify('日记已刷新');break
 case 'inbox':inboxPage();break
 case 'toggleNotify':notifyAI=(await api('/settings/notify',{enabled:!notifyAI})).enabled;about();break
 case 'unlock':{
  const data=await api(entryPath(n)+'/unlock',{answer:$('#guess').value})
  if(!data.unlocked)throw Error('再想想看。')
  notes[+v]=fromServer(data.entry);showNote(notes[+v]);break}
 case 'linked':showNote(n);break
 case 'continue':{
  const source=current
  draft={date:diaryToday(),author:me,body:'',title:'',weather:'晴',visibility:source.visibility==='shared'?'shared':'private',replies:[],continues_entry_id:source.id,parentTitle:source.title}
  go('write');break}
 case 'revise':
  editingReply=current.replies[+v]
  popup('编辑回应',`<textarea aria-label="回应" id="response">${esc(editingReply.body)}</textarea>${btn('saveReply','保存','','solid')+btn('askErase','删除回应')}`);break
 case 'saveReply':await changeReply(false);break
 case 'askErase':popup('删除回应？',btn('erase','确认删除','','solid')+btn('close','取消'));break
 case 'erase':await changeReply(true);break
 case 'close':modal.close();break
 case 'back':
  if(view==='write'&&draft.edited){popup('放弃这次书写？',btn('discard','放弃修改','','solid')+btn('close','继续写'));break}
  back();break
 case 'discard':draft=null;back();break
 case 'library':go('library');break
 case 'home':stack=[];view='home';render();break
 case 'new':start();break
 case 'writeDay':start();draft.date=chosenDay;render();break
 case 'save':await commit();break
 case 'font':gather();settings();break
 case 'styleSave':prefs.setFont=true;prefs.font=+$('#face').value;prefs.size=+$('#size').value;savePrefs();modal.close();if(view==="write"){app.dataset.changed="true";grow()}else render(scrollY);break
 case 'people':popup('参与者',`<p>${esc(names())}</p><p>当前署名　${esc(who(me))}</p><p>参与者名称可在管理页修改。</p>`);break
 case 'theme':
  if(+v===5){popup('自定义封面',`<label>书名<input id="name" maxlength="10" value="${esc(prefs.name)}"></label><label>选择封面图片<input id="coverFile" type="file" accept="image/png,image/jpeg,image/webp"></label><label>内页主题<select id="inner">${options(themes.slice(0,5).map((t,i)=>[i,t]),prefs.inner??(prefs.theme===5?4:prefs.theme))}</select></label>${btn('custom','应用','','solid')}`);break}
  prefs.theme=+v;savePrefs();render();break
 case 'custom':{
  const f=$('#coverFile').files[0],img=f?await imageFile(f):prefs.cover
  if(!img)throw Error('请先选择一张封面图。')
  const next={...prefs,cover:img,theme:5,inner:+$('#inner').value,name:$('#name').value.trim()||'我的手记'}
  store(prefsKey,next);Object.assign(prefs,next);render();break}
 case 'history':browse();break
 case 'tab':mode=+v;chosenDay='';render();break
 case 'prev':case 'next':{let d=new Date(month+'-01T12:00:00');d.setMonth(d.getMonth()+(a==='next'?1:-1));month=day(d).slice(0,7);chosenDay='';render();break}
 case 'choose':popup('选择月份',`<input id="month" type="month" aria-label="月份" value="${month}">${btn('month','查看','','solid')}`);break
 case 'month':if(!/^\d{4}-(0[1-9]|1[0-2])$/.test($('#month').value))throw Error('请输入有效月份。');month=$('#month').value;chosenDay='';render();break
 case 'day':chosenDay=chosenDay===v?'':v;render();break
 case 'search':popup('搜索与筛选',`<input type="search" id="query" placeholder="搜标题、作者或正文" value="${esc(query)}"><label>参与者<select id="actor">${options([['','所有人'],...peopleOpts()],actor)}</select></label><label><input id="marks" type="checkbox" ${marksOnly?'checked':''}> 只看书签</label>${btn('results','查找','','solid')}`);$('#query').focus();break
 case 'results':query=$('#query').value.trim();actor=$('#actor').value;marksOnly=$('#marks').checked;mode=1;month=filtered()[0]?.date.slice(0,7)||month;render();break
 case 'reset':query='';actor='';marksOnly=false;render();break
 case 'read':showNote(n);break
 case 'pick':
  if(view==='home'||star===n.id)showNote(n)
  else{star=n.id;render()}break
 case 'sea':year='';seaActor='';star='';seaPage=0;go('sea');break
 case 'years':case 'actors':case 'filter':skyFilter();break
 case 'applySky':year=$('#year').value;seaActor=$('#skyAuthor').value;seaPage=0;star='';render();break
 case 'all':year='';seaActor='';seaPage=0;star='';render();break
 case 'walk':turnWalk(+v,true);break
 case 'openWalk':star=n.id;showNote(n);break
 case 'galaxy':seaPage=(seaPage+1)%Math.ceil(cosmos().length/9);render();break
 case 'random':{const pool=cosmos();const i=Math.floor(Math.random()*pool.length);star=pool[i].id;seaPage=Math.floor(i/walkSize[prefs.theme]);showNote(pool[i]);break}
 case 'mark':modal.close();prefs.marks=prefs.marks.includes(current.id)?prefs.marks.filter(id=>id!==current.id):[...prefs.marks,current.id];savePrefs();render(scrollY);notify(prefs.marks.includes(current.id)?'已夹入书签':'已移除书签');break
 case 'more':popup('这一页',btn('continue','续写这一页')+btn('mark','切换书签')+((current.author===me)?btn('edit','修改日记')+btn('remove','删除日记'):'')+btn('font','字体与字号'));break
 case 'edit':start(current);break
 case 'remove':popup('删除这一页？','<p>这篇日记和全部回应将一并删除，无法撤销。</p>'+btn('delete','确认删除','','solid')+btn('close','取消'));break
 case 'delete':{
  const next=notes.filter(x=>x!==current)
  await api(entryPath(current),null,'DELETE');unread=unread.filter(r=>r.entry_id!==current.id)
  notes=next;star='';seaPage=0;back();break}
 case 'reply':popup('写回应','<textarea id="response" placeholder="在书页间留一张纸条…" aria-label="回应"></textarea>'+btn('respond','夹入书页','','solid'));$('#response').focus();break
 case 'respond':await respond();break
 }
}


let busy=false
document.addEventListener('click',async e=>{
 const b=e.target.closest('[data-a]')
 if(!b||busy)return
 busy=true
 try{await act(b.dataset.a)}
 catch(e){report(e)}
 finally{busy=false}
})
document.addEventListener('input',e=>{
 if(view==='write'&&app.contains(e.target)){
  draft.edited=true
  if(e.target.id==='body')grow()
  if(e.target.id==='date')$('#when').textContent=e.target.value.replace('-',' 年 ').replace('-',' 月 ')+' 日'
  if(e.target.id==='privacy'){$('.privacy svg').outerHTML=icon(e.target.value==='shared'?'open':'lock');changeScope()}
  gather()
 }
 if(['size','face'].includes(e.target.id))sample()
})
window.addEventListener('popstate',()=>{
 if(view==='home')return
 if(busy||modal.open||view==='write'&&draft?.edited||stack.length>1)history.pushState({inside:true},'')
 if(busy)return
 if(modal.open){modal.close();return}
 act('back').catch(report)
})
document.addEventListener('keydown',e=>{
 if(e.key==='Enter'&&e.target.id==='query')act('results')
 if(e.key==='Escape'&&view!=='home'&&!modal.open&&!busy)act('back')
})
window.addEventListener('beforeunload',e=>{if(view==='write'&&draft?.edited){e.preventDefault();e.returnValue=true}})
init().catch(()=>{app.innerHTML='<div class="waiting">暂时无法读取日记。<a href="?classic=1">回到原版</a></div>'})

