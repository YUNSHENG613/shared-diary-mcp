'use strict'
const $=q=>document.querySelector(q),app=$('#app'),modal=$('#modal')
const paths={roam:'M16 1L19 13L31 16L19 19L16 31L13 19L1 16L13 13ZM16 1V31M1 16H31M7 7L13 13M25 7L19 13M7 25L13 19M25 25L19 19',back:'M20 5L9 16L20 27',next:'M12 5L23 16L12 27',down:'M7 12L16 21L25 12',check:'M4 16L12 24L28 7',lock:'M6 14H26V29H6ZM10 14V8a6 6 0 0 1 12 0V14M16 20V23',open:'M6 14H26V29H6ZM10 14V8a6 6 0 0 1 12 0',image:'M3 5H29V27H3ZM3 22L12 13L21 22L26 17L29 20M20 11a2 2 0 1 0 4 0a2 2 0 1 0-4 0',nib:'M4 28L8 10L20 6L26 12L22 24ZM4 28L14 18M14 16a2 2 0 1 0 4 0a2 2 0 1 0-4 0M20 6L24 2L30 8L26 12',more:'M4 16h1M16 16h1M27 16h1',filter:'M4 7H15M21 7H28M4 16H8M14 16H28M4 25H18M24 25H28M15 7a3 3 0 1 0 6 0a3 3 0 1 0-6 0M8 16a3 3 0 1 0 6 0a3 3 0 1 0-6 0M18 25a3 3 0 1 0 6 0a3 3 0 1 0-6 0',sun:'M23 16a7 7 0 1 0-14 0a7 7 0 1 0 14 0M16 2V5M16 27V30M2 16H5M27 16H30M6 6L8 8M24 24L26 26M6 26L8 24M24 8L26 6'}
function icon(id){return `<svg aria-hidden="true" viewBox="0 0 32 32">${drawings[id]||'<path d="'+paths[id]+'"/>'}</svg>`}
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const btn=(a,html,label='',cl='')=>`<button type="button" class="${cl}" data-a="${esc(a)}" ${label?'aria-label="'+esc(label)+'" title="'+esc(label)+'"':''}>${html}</button>`
const art=(f,x,y,w,h,cl='')=>`<span aria-hidden="true" class="art ${cl}" style="aspect-ratio:${w}/${h};background-image:url('assets/night/art/${f}.webp');background-size:${86300/w}% auto;background-position:${x/(863-w)*100}% ${y/(1823-h)*100}%"></span>`
const diam='<div aria-hidden="true" class="diam">◆</div>'
const bar=(title,right='')=>`<header>${btn('back',icon('back'),'返回')}<h2>${title}</h2><div>${right}</div></header>`
const pad=n=>String(n).padStart(2,'0'),day=(d=new Date())=>[d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join('-')
let prefsKey=''
function load(k,d){try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}}
function store(k,d){try{localStorage.setItem(k,JSON.stringify(d))}catch{throw Error('保存失败。请检查浏览器存储空间或换用更小的图片。')}}
const prefs={theme:0,font:0,size:18,cover:'',name:'我的手记',marks:[]}
let notes=[],people=[],me='',current=null,draft=null,view='home',stack=[],month=day().slice(0,7),mode=0,query='',year='',star='',chosenDay='',timer
const faces=['宋体','霞鹜文楷','小赖体'],themes=['星夜手记','花信集','雾中森林','潮汐','旧时光','自定义']
const who=id=>people.find(x=>x.id===id)?.display_name||'未署名'
const names=()=>people.map(p=>p.display_name).join(' · ')
const idx=n=>notes.indexOf(n)
const starColor=n=>people.findIndex(x=>x.id===n.author)%2===0?'warm':'cool'
const order=()=>notes.sort((a,b)=>b.date.localeCompare(a.date)||b.created.localeCompare(a.created)||b.id.localeCompare(a.id))
function personalize(){
 decorate()
 document.body.style.setProperty('--size',prefs.size+'px')
 document.body.style.setProperty('--body',['var(--serif)','wen,var(--serif)','lai,var(--serif)'][prefs.font])
}
function notify(msg){const el=$('#status');el.textContent=msg;clearTimeout(timer);timer=setTimeout(()=>el.textContent='',2800)}
function popup(name,html){
 modal.innerHTML=`<div class="row"><h3>${esc(name)}</h3>${btn('close',icon('x'),'关闭')}</div>${html}<div role="alert" class="error"></div>`
 if(!modal.open)modal.showModal()
}
function report(e){if(modal.open)modal.querySelector('.error').textContent=e.message;else notify(e.message)}
function go(page){if(view==="home"&&!history.state?.inside)history.pushState({inside:true},"");stack.push([view,scrollY,current?.id]);view=page;render()}
function back(){const [p,y,id]=stack.pop()||['home',0];if(p==='read'){current=notes.find(n=>n.id===id);if(!current)return back()}view=p;render(y)}
function render(y=0){
 modal.close();personalize()
 document.body.dataset.view=view;app.className=view;app.toggleAttribute("data-changed",!!prefs.setFont)
 app.innerHTML=({home,write,history:timeline,read,sea,library})[view]()
 window.scrollTo(0,y)
 if(view==='write')grow()
 if(view==='read')fetchReplies(current)
}
const books=[[39,298,252,330],[316,298,252,330],[586,298,247,330],[38,779,253,323],[315,779,252,323]]
function book(i){return i===5?`<img class="custom" alt="" src="${esc(prefs.cover)}">`:art('shelf',...books[i])}
function starBtn(n,i,x,y,selected=false){
 return `<button class="star ${starColor(n)} ${selected?'selected':''}" style="left:${x}%;top:${y}%;--delay:-${i*.75}s" data-a="pick:${idx(n)}" aria-label="${esc(n.date+' '+n.title)}"><b></b></button>`
}
function home(){
 const i=prefs.theme, title=i===5?prefs.name:themes[i]
 const points=[[48,63],[68,37],[33,38],[60,53],[24,55],[51,27],[76,58],[35,69],[49,46],[61,72],[24,27],[60,21]]
 return `<header>${btn('about',icon('book')+'共同日记'+inboxBadge(),'关于这本日记','brand')}${btn('library',icon('palette'),'藏书室')}</header>
 <section class="hero">
 <div class="mast"><h1 class="${title.length>5?'small':''}">${esc(title)}</h1>${i?`<div class="roman">${['','Letters in Bloom','Silva','Tides','Memoria','Journal'][i]}</div>`:art('chart',219,302,427,68,'script')}</div>
 <div class="map ${i?'other':''}">
 ${i?frontispiece(i):art('chart',1,393,861,872,'disk')+visible().filter(n=>!n.locked).slice(0,points.length).map((n,j)=>starBtn(n,j,...points[j])).join('')}
 </div>
 <nav>${[['new','写日记',114,137],['history','翻日记',361,139],['sea','漫游',612,139]].map(([a,l,x,w],k)=>btn(a,(i?icon(['pen','book','compass'][k]):art('chart',x,1376,w,137,'navicon'))+l)).join('')}</nav>
 </section>${diam}`
}
function library(){
 return bar('藏书室',btn('home',icon('check'),'完成'))+`<div class="shelves">${themes.map((t,i)=>btn('theme:'+i,`<span class="volume">${i===5&&!prefs.cover?'<span class="plus">＋</span>':book(i)}${i===prefs.theme?'<b>✓</b>':(i===0?'<b class="seal">✦</b>':'')}</span><span>${i===5&&prefs.cover?esc(prefs.name):t}</span>`,'','book')).join('')}</div>
 <div class="settings">${btn('font',icon('pen')+'正文字体<span>'+faces[prefs.font]+'</span>'+icon('next'))}
 ${btn('people',icon('roam')+'参与者<span>'+esc(names())+'</span>'+icon('next'))}
 ${btn('about',icon('book')+'日记信息<span>'+('备份与设置')+'</span>'+icon('next'))}</div>${diam}`
}
function options(values,val){return values.map(([v,t])=>`<option value="${esc(v)}" ${String(v)===String(val)?'selected':''}>${esc(t)}</option>`).join('')}
const peopleOpts=()=>people.map(p=>[p.id,p.display_name])
const weather=['晴','阴','多云','雨','雪','雾','风','未记']
function write(){
 const n=draft, fixed=n.id
 return bar('落笔',btn('font',icon('nib'),'笔迹'))+`<section class="stationery">
 <div class="datebox">${edition()?motif(1,'corner'):art('page',468,158,350,250,'moon')}
 <label class="date"><span id="when">${n.date.replace('-',' 年 ').replace('-',' 月 ')} 日</span>${!fixed?icon('down')+'<input type="date" id="date" max="'+diaryToday()+'" aria-label="日记日期" required value="'+n.date+'">':''}</label>
 <div class="by">${esc(who(me))}<em></em>${icon('sun')}<select aria-label="天气" id="weather">${options(weather.map(v=>[v,v]),n.weather)}</select></div></div>
 ${draft.continues_entry_id?'<small class="continuing">续写 · '+esc(draft.parentTitle)+'</small>':''}
 <input id="title" maxlength="80" aria-label="标题" placeholder="写下标题" value="${esc(n.title)}">
 <textarea id="body" aria-label="日记正文" placeholder="今天，想记下什么？">${esc(n.body)}</textarea>
 ${edition()?motif(3,'footprint'):art('page',1,1284,349,322,'flowers')}</section>
 ${fixed?"":sharingFields(n)}
 <div class="toolbar"><label class="privacy">${icon(n.visibility==='shared'?'open':'lock')}${fixed?visibility(n):`<select id="privacy" aria-label="可见范围">${options([['shared','共同可见'],['private','仅自己可见'],['selected','指定可见'],['challenge','惊喜日记']],n.visibility)}</select>`}</label>

 ${btn('font','Aa','字体设置')+btn('save',icon('pen')+'保存','','solid')}</div>${diam}`
}
function visibility(n){return ({private:'仅自己可见',selected:'指定可见',shared:'共同可见',challenge:'惊喜日记'})[n.visibility]}
function grow(){const box=$('#body');box.style.height='auto';box.style.height=box.scrollHeight+2+'px'}
function gather(){
 if(view!=='write')return
 Object.assign(draft,{date:$('#date')?.value||draft.date,author:me,weather:$('#weather').value,visibility:$('#privacy')?.value||draft.visibility,title:$('#title').value,body:$('#body').value})
}
function start(n){
 draft=n?{...n,editing:true}:{date:diaryToday(),author:me,body:'',title:'',weather:'晴',visibility:'shared',replies:[]}
 go('write')
}
function read(){
 let n=current
 return `<div class="ribbon ${prefs.marks.includes(n.id)?'on':''}">${btn('mark',edition()?(prefs.marks.includes(n.id)?'◆':'◇'):(prefs.marks.includes(n.id)?'✦':'✧'),prefs.marks.includes(n.id)?'移除书签':'夹入书签')}</div>`+bar('阅览',btn('more',icon('more'),'更多'))+`<article>
 ${edition()?motif(0,'headingArt'):art('note',295,154,269,94,'comet')}
 <h1>${esc(n.title)}</h1>
 <div class="meta">${esc(n.date.replaceAll('-','.'))}　·　${esc(who(n.author))}${n.weather&&n.weather!=='未记'?'　·　'+esc(n.weather):''}${n.visibility!=='shared'?'　·　'+esc(scopeText(n)):''}</div>${diam}
 ${writingTime(n)}<div class="prose">${esc(n.body)}</div>
 ${related(n)}
 <div id="replies">${replies(n)}</div>${btn('reply',icon('pen')+'写回应','','respond')}
 <div class="number">—　${Number(n.date.slice(-2))}　—</div></article>${diam}`
}
