'use strict'
// 自定义封面单独选择内页，所有页面从同一处取得当前装帧。
const editions=[
 ['星历','星轨','星海'],
 ['花历','花径','花间漫游'],
 ['林间手记','林径','林间漫游'],
 ['潮汐日志','航线','海上漫游'],
 ['旧日历','足迹','时光漫游']
]
const edition=()=>prefs.theme===5?(prefs.inner??4):prefs.theme
const labels=()=>editions[edition()]
function decorate(){
 const k=prefs.theme===5&&['home','sea'].includes(view)?5:edition()
 document.body.dataset.cover=prefs.theme
 document.body.dataset.theme=k
 document.body.classList.toggle('daybook',k!==0&&view!=='library')
 document.title=(prefs.theme===5?prefs.name:themes[k])+' · 共同日记'
 document.querySelector('meta[name=theme-color]').content=view==='library'?'#09192c':['#09192c','#fff5e6','#edf0e7','#edf5f6','#f6e7d1','#f7f3ec'][k]
}
function motif(i,cl=''){
 const col=i%4,row=edition()-1
 return `<span class="motif ${cl}" aria-hidden="true" style="background-position:${col*100/3}% ${row*100/3}%"></span>`
}
paths.compass='M30 16a14 14 0 1 1-28 0a14 14 0 1 1 28 0M9 23l4-10L23 9l-4 10Z M13 13l6 6'


const walkSize=[9,3,4,1,1,1]
const walkInfo=['','点花束收信，点信笺阅读当天的日记','点浮岛走进森林，沿着路标翻日记','点鲸鱼去海边，左右滑动换漂流瓶，点瓶子读信','点相机翻看胶卷，左右滑动换画面，轻点照片读日记','点画框进入日历，左右翻动，点日期阅读']
const walkTitle=['星海','花间信匣','林间小径','漂流瓶','记忆胶卷','日历漫游']
const randomIcons=['compass','mail','twig','waves','reel','dateLeaf']
Object.assign(paths,{
 mail:'M3 9L16 2L29 9V27H3ZM3 9L16 19L29 9 M3 27L12 16 M29 27L20 16',
 twig:'M5 28Q6 13 22 9 M9 17Q-2 10 10 3Q16 11 9 17ZM16 12Q19 2 29 5Q27 15 16 12ZM6 23Q15 12 22 22Q15 28 6 23Z',
 waves:'M2 16Q5 12 9 16T16 16T23 16T30 16 M2 23Q5 19 9 23T16 23T23 23T30 23 M10 10A6 6 0 0 1 22 10',
 reel:'M28 15A12 12 0 1 1 4 15A12 12 0 1 1 28 15ZM16 27H30 M18 9a2 2 0 1 0-4 0a2 2 0 1 0 4 0 M18 21a2 2 0 1 0-4 0a2 2 0 1 0 4 0 M12 15a2 2 0 1 0-4 0a2 2 0 1 0 4 0 M24 15a2 2 0 1 0-4 0a2 2 0 1 0 4 0',
 dateLeaf:'M4 7H28V21L21 28H4ZM4 13H28M10 3V10M22 3V10M21 28V21H28'
})
const drawLabel=['随机漫游','随机拆一封','随鹿走一程','捞一个漂流瓶','随机放映','随手翻一天']

function frontispiece(k){
 const art=k===5?`<span class="portrait"><img alt="" src="${esc(prefs.cover)}"></span>`:'<span class="painting" aria-hidden="true"></span>'
 return btn('sea',art,walkTitle[k],'portal')
}
function turnWalk(delta,refocus=false){
 const pool=cosmos(),pages=Math.ceil(pool.length/walkSize[prefs.theme])
 if(view!=='sea'||!prefs.theme||pages<=1)return
 seaPage=(seaPage+delta+pages)%pages
 star=''
 render()
 if(refocus)app.querySelector('[data-a="walk:'+delta+'"]')?.focus({preventScroll:true})
}
function openWalk(n,content,cl){
 return btn('openWalk:'+idx(n),content,'阅读 '+n.date+' '+n.title,cl)
}
const dated=n=>n.date.replaceAll('-','.')
const headline=n=>`<strong>${esc(n.title)}</strong>`
function mailbox(page){
 return `<div class="postbag" data-count="${page.length}">${page.map((n,i)=>openWalk(n,
  `<span class="letterDate">${dated(n)}</span>${headline(n)}${motif([1,0,3][i],'pressedBloom')}`,'letterNote')).join('')}
  <span class="prop letters" aria-hidden="true"></span></div>`
}
function footpath(page){
 const points=[[31,13],[71,34],[33,57],[65,81]]
 return `<div class="woods">
 <svg class="route" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path vector-effect="non-scaling-stroke" d="M10 -3C5 12 20 13 31 13S88 14 71 34S12 35 33 57S90 61 65 81S32 81 40 103"/></svg>
 <span class="prop deer" aria-hidden="true"></span>${motif(3,'firs')}
 ${page.map((n,i)=>`<div class="waypoint" style="left:${points[i][0]}%;top:${points[i][1]}%">${openWalk(n,'<small>'+dated(n)+'</small>'+headline(n),'sign')}</div>`).join('')}</div>`
}
function drift([n]){
 return openWalk(n,`<span class="prop bottle" aria-hidden="true"></span>
 <span class="message"><small>${dated(n)}　·　${esc(who(n.author))}</small>${headline(n)}</span>`,'drift')
}
function film([n],pool){
 const i=pool.indexOf(n)
 function frame(item,step){
  if(!item)return '<span class="cell"></span>'
  const num=/^d[0-5]$/.test(item.id)?Number(item.id[1]):Array.from(String(item.id)).reduce((a,c)=>(a*31+c.codePointAt(0))%997,0)%6
  const picture=item.photo?`<span class="cell"><img alt="" src="${esc(item.photo)}"></span>`:
  `<span aria-hidden="true" class="cell" style="background-position:${(num%2)*100}% ${Math.floor(num/2)*50}%"></span>`
  return step?picture.replace('<span ',`<span data-a="walk:${step}" `):picture
 }
 const frames=`<span class="filmroll">${frame(pool[i-1],-1)}${frame(n,0)}${frame(pool[i+1],1)}<small>▸　${pad(i+1)} A</small></span>`
 return openWalk(n,frames+`<span class="filmLabel"><small>${dated(n)}</small>${headline(n)}</span>`,'projection')
}
function desk([n]){
 const [year,month,date]=n.date.split('-')
 const weekday='日一二三四五六'[new Date(n.date+'T12:00:00').getDay()]
 return openWalk(n,`<span class="coverPhoto"><img alt="" src="${esc(prefs.cover)}"></span>
 <span class="leaf"><small>${year} 年 ${month} 月</small><b>${date}</b><small>星期${weekday}</small>${headline(n)}</span>`,'desk')
}
function wander(pool){
 const k=prefs.theme,count=walkSize[k],pages=Math.ceil(pool.length/count)
 const selected=pool.findIndex(n=>n.id===star)
 seaPage=selected>=0?Math.floor(selected/count):Math.min(seaPage,Math.max(pages-1,0))
 const page=pool.slice(seaPage*count,seaPage*count+count)
 const head=bar(walkTitle[k],btn('filter',icon('filter'),'筛选日记'))+
 `<div class="filters">${btn('years',(year||'全部年份')+icon('down'))+btn('actors',(seaActor?esc(who(seaActor)):'所有人')+icon('down'))}</div>`
 if(!page.length)return head+`<div class="empty"><p>这里还没有日记。</p>${year||seaActor?btn('all','取消筛选'):btn('new',icon('pen')+'写一篇日记')}</div>`
 const renderScene=[null,mailbox,footpath,drift,film,desk][k]
 const nav=pages<=1?'':`<div class="walker">${btn('walk:-1',icon('back'),'上一组')}<span aria-live="polite">${pad(seaPage+1)}　/　${pad(pages)}</span>${btn('walk:1',icon('next'),'下一组')}</div>`
 return head+`<section class="journey">${renderScene(page,pool)}${nav}</section>
 <div class="water">${btn('random',icon(randomIcons[k])+drawLabel[k],'随机漫游 · '+drawLabel[k],'random')}</div>`
}
// The same controls work with touch, mouse or a keyboard.
let swipe=null
app.addEventListener('touchstart',e=>{
 swipe=e.touches.length===1&&e.target.closest('.journey')?e.touches[0]:null
},{passive:true})
app.addEventListener('touchend',e=>{
 if(!swipe)return
 const dx=e.changedTouches[0].clientX-swipe.clientX,dy=e.changedTouches[0].clientY-swipe.clientY
 swipe=null
 if(Math.abs(dx)>45&&Math.abs(dx)>Math.abs(dy)*1.7){if(e.cancelable)e.preventDefault();turnWalk(dx<0?1:-1)}
},{passive:false})
app.addEventListener('touchcancel',()=>swipe=null)
app.addEventListener('keydown',e=>{
 if(view==='sea'&&prefs.theme&&!modal.open&&['ArrowLeft','ArrowRight'].includes(e.key)){
  e.preventDefault();turnWalk(e.key==='ArrowRight'?1:-1,true)
 }
})

