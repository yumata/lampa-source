const test=require('node:test')
const assert=require('node:assert/strict')
global.window={}
require('../desktop/Resources/web/devices.js')
const {merge}=window.IskraDevices
delete global.window
const id=c=>c.media_type+'_'+c.id
const item=(id,type='movie')=>({id,media_type:type})
const playlist=(...items)=>({playlists:{'list:A':{name:'A',items}}})
const rows=out=>out.playlists['list:A'].items.map(id).sort()
test('simultaneous additions preserve movies and shows with the same numeric ID',()=>{
 const a=playlist(item(1)),b=playlist(item(1),item(2)),c=playlist(item(1),item(2,'tv'))
 const result=merge(a,b,c,id)
 assert.deepEqual(rows(result),['movie_1','movie_2','tv_2'])
 assert.deepEqual(rows(merge(b,b,result,id)),rows(result))
 assert.deepEqual(rows(merge({},b,c,id)),rows(result))
})
test('removals survive additions from the other device',()=>{
 const base=playlist(item(1),item(2))
 const local=playlist(item(2))
 const remote=playlist(item(1),item(2),item(3))
 assert.deepEqual(rows(merge(base,local,remote,id)),['movie_2','movie_3'])
 assert.deepEqual(rows(merge(base,remote,local,id)),['movie_2','movie_3'])
 assert.deepEqual(Object.keys(merge(base,base,{playlists:{}},id).playlists),[])
})
test('independent scores and renamed tier lists are kept',()=>{
 const board=(name,scores)=>({boards:{abc:{name,scores,grades:[]}}})
 const a=board('A',{movie_1:'S'})
 const b=board('B',{movie_1:'A'})
 const c=board('A',{movie_1:'S',tv_1:'C'})
 const combined=merge(a,b,c,id).boards.abc
 assert.equal(combined.name,'B')
 assert.deepEqual({...combined.scores},{movie_1:'A',tv_1:'C'})
})
test('the most recently updated resume position wins',()=>{
 const at=updated=>({positions:{123:{updated}}})
 assert.equal(merge(at(10),at(30),at(20),id).positions[123].updated,30)
 assert.equal(merge(at(10),at(20),at(30),id).positions[123].updated,30)
})
test('a removed bookmark and a new bookmark do not collide',()=>{
 const original={later:{movie_1:item(1)}}
 const phone={later:{}}
 const pc={later:{movie_1:item(1),movie_2:item(2)}}
 assert.deepEqual(Object.keys(merge(original,phone,pc,id).later),['movie_2'])
})
