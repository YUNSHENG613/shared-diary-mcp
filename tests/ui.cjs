// Unit tests for the view functions and data binding. No browser, network or real data.
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm"),assert=require("node:assert/strict")
const dir=path.resolve(__dirname,"../src/shared_diary/static/night")
const src=["icons.js","book.js","skins.js","shared.js","night.js"].map(n=>fs.readFileSync(path.join(dir,n),"utf8")).join("\n")
const nodes=new Map()
function el(key){
 if(!nodes.has(key))nodes.set(key,{
  value:"",style:{setProperty(){}},dataset:{},classList:{toggle(){}},toggleAttribute(){},
  addEventListener(){},focus(){},scrollIntoView(){},querySelector:el,contains(){return true},
  close(){this.open=false},showModal(){this.open=true}
 })
 return nodes.get(key)
}
let sent=[],saved=[],calls=[]
const row={id:"one",body:"旧页首句\n\n只读校验 <img> &",author_id:"a",visibility:"shared",diary_day:"2025-11-02",created_at:"2025-11-02T04:00:00.000000+00:00",updated_at:"2025-11-02T04:00:00.000000+00:00"}
const payload={
 "/me":{me:{id:"a"},participants:[{id:"a",display_name:"甲"},{id:"b",display_name:"乙"}],timezone:"Asia/Shanghai"},
 "/inbox":{replies:[]},"/timeline?limit=300":{entries:[row,{...row,id:"two",body:null,visibility:"challenge",locked:true,preview:"锁定",challenge_question:"问",author_id:"b"}]},
 "/entries/one":{entry:row},"/entries/one/replies":{replies:[{author_id:"a",body:"回信",id:"response"}]},
 "/entries/two/unlock":{unlocked:true,entry:{...row,id:"two",author_id:"b",body:"【解锁】 · 雨\n\n内容"}},
 "/entries/new/replies":{replies:[]}
}
async function fetch(url,options){
 const route=url.replace("/api/fixture","")
 calls.push(route)
 const body=options.body&&JSON.parse(options.body)
 if(body)sent.push(body)
 const data=route==="/entries"?{entry:{...row,...body,id:"new"}}:payload[route]
 assert.ok(data,route)
 return {ok:true,json:async()=>data}
}
const env={
 document:{body:el("body"),addEventListener(){},querySelector:el,querySelectorAll:()=>[{value:"b"}]},
 location:{pathname:"/diary/fixture/"},scrollY:0,window:{scrollTo(){},addEventListener(){}},history:{state:{inside:true}},
 localStorage:{getItem(){return null},setItem(k,v){saved.push([k,v])}},
 setTimeout(){},clearTimeout(){},fetch,assert,console,el,saved,sent,calls
}
vm.createContext(env)
vm.runInContext(src.replace("init().catch","const ready=init().catch"),env)
vm.runInContext(`(async()=>{
 await ready
 assert.ok(app.innerHTML.includes('写日记'),app.innerHTML)
 assert.equal(notes.length,2)
 assert.equal(cosmos().length,1)
 const old=notes.find(x=>x.id==='one')
 assert.equal(old.legacy,true)
 assert.equal(old.title,'旧页首句')
 current=old
 await putServer({...old,editing:true})
 assert.equal(sent.at(-1).body,old.body)
 for(let theme=0;theme<6;theme++){
  prefs.theme=theme
  if(theme===5){prefs.cover="data:image/png;base64,AA==";prefs.inner=1}
  assert.ok(home().includes('翻日记'))
  assert.ok(sea().includes('随机漫游'))
  assert.ok(!sea().includes('锁定'))
  view='history';month='2025-11'
  for(mode=0;mode<3;mode++)assert.ok(timeline().includes('锁定'))
  view='read'
  assert.ok(read().includes('&lt;img&gt;'))
  assert.ok(!read().includes('undefined'))
  draft={date:'2025-11-02',visibility:'shared',title:'',body:'',weather:'晴'}
  assert.ok(write().includes('指定可见'))
  assert.ok(write().includes('惊喜日记'))
  assert.ok(!write().includes('插入图片'))
 }
 prefs.theme=1
 await act('history')
 await act('read:'+idx(old))
 await fetchReplies(current)
 assert.ok(replies(old).includes('编辑回应'))
 await act('continue')
 assert.equal(draft.continues_entry_id,'one')
 el('#date').value='2025-11-03'
 el('#title').value='续页';el('#body').value='接着写';el('#weather').value='晴';el('#privacy').value='challenge'
 el('#answers').value='yes | 是';el('#question').value='提问'
 await act('save')
 assert.equal(sent.at(-1).continues_entry_id,'one')
 assert.equal(sent.at(-1).audience[0],'b')
 assert.equal(sent.at(-1).challenge_answers.length,2)
 assert.equal(sent.at(-1).body,'【续页】 · 晴\\n\\n接着写')
 await act('back')
 assert.equal(current.id,'one')
 const pos=notes.findIndex(n=>n.locked)
 await act('read:'+pos)
 assert.ok(modal.innerHTML.includes('惊喜日记'))
 await act('unlock:'+pos)
 assert.equal(current.body,'内容')
 await act('mark')
 assert.equal(saved.at(-1)[0],'nocturne-settings:a')
 assert.ok(!saved.at(-1)[1].includes('接着写'))
 console.log('PASS: six themes, timeline, old text, visibility, replies, continuation, unlock and bookmark')
})()`,env).catch(e=>{console.error(e);process.exitCode=1})

