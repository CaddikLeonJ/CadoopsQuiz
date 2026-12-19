const{test,after,before}=require('node:test'),assert=require('node:assert/strict');const{server,rooms}=require('../server.js');let base;
before(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));base='http://127.0.0.1:'+server.address().port});after(()=>new Promise(r=>server.close(r)));
async function req(path,data,token){let r=await fetch(base+path,{method:data?'POST':'GET',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:data?JSON.stringify(data):undefined});return{status:r.status,body:await r.json()}}
test('two phones and a TV share room state while answers remain private',async()=>{let room=await req('/api/rooms',{capacity:100,auto:false,categories:['General Knowledge'],rounds:[{mode:'classic',count:2}]});assert.equal(room.status,201);let{code,hostToken}=room.body;let a=await req('/api/rooms/'+code+'/join',{name:'Leon'}),b=await req('/api/rooms/'+code+'/join',{name:'Coops'});await req('/api/rooms/'+code+'/host',{action:'start'},hostToken);let g=rooms.get(code);for(let n=0;n<30&&g.phase!=='question';n++){if(g.phase==='roundIntro')g.host(hostToken,{action:'startRound'},Date.now());else if(g.deadline)g.tick(g.deadline);else throw new Error('Unexpected quiz phase: '+g.phase)}assert.equal(g.phase,'question');let tv=await req('/api/rooms/'+code);assert.equal(tv.body.players.length,2);assert.equal(tv.body.me,null);assert.equal(tv.body.q.answer,undefined);assert.equal(tv.body.q.mode,'classic');let option=tv.body.q.options[0],key=String(option).trim().replace(/^the\s+/i,'').match(/[A-Za-z0-9]/)[0].toUpperCase();let answer=await req('/api/rooms/'+code+'/answer',{value:key},a.body.token);assert.equal(answer.body.me.answer.value,key);assert.equal(answer.body.q.answer,undefined);let forged=await req('/api/rooms/'+code+'/host',{action:'reveal'},b.body.token);assert.equal(forged.status,400);await req('/api/rooms/'+code+'/host',{action:'reveal'},hostToken);let revealed=await req('/api/rooms/'+code);assert.ok(revealed.body.q.answer);let cached=await req('/api/rooms/'+code+'?v='+revealed.body.version);assert.equal(cached.body.unchanged,true)});

test('multiplayer server loads the full research banks',async()=>{let room=await req('/api/rooms',{capacity:4,auto:false,categories:['House of the Dragon'],rounds:[{mode:'classic',count:20},{mode:'toxic',count:20}]});assert.equal(room.status,201);assert.equal(room.body.state.total,40)});
test('server can serve bank scripts referenced by its own homepage',async()=>{assert.equal((await fetch(base+'/banks/general-knowledge.js')).status,200)});
test('health and static homepage are served; source server file is private',async()=>{let health=await req('/api/health');assert.equal(health.body.ok,true);assert.equal((await fetch(base+'/')).status,200);assert.equal((await fetch(base+'/server.js')).status,404)});

test('built-in player themes stream through multiplayer server, including phone byte ranges',async()=>{
  const tracks=['Cadoops Quiz Ace Ventura Alrighty Then Scream.mp3','Cadoops Quiz Final Fantasy Fanfare.mp3','Cadoops Quiz SpongeBob - Sweet Victory.mp3','Cadoops Quiz The Ting Tong Song.mp3'];
  for(const file of tracks){
    const url=base+'/'+encodeURI(file);
    const full=await fetch(url);
    assert.equal(full.status,200,file+' full audio');
    assert.match(full.headers.get('content-type')||'',/audio\/mpeg/);
    await full.arrayBuffer();
    const part=await fetch(url,{headers:{Range:'bytes=0-15'}});
    assert.equal(part.status,206,file+' partial audio');
    assert.match(part.headers.get('content-range')||'',/^bytes 0-15\/\d+$/);
    assert.equal((await part.arrayBuffer()).byteLength,16);
  }
});

test('the new Ting Tong theme can be claimed as a unique multiplayer theme',async()=>{
  const first=await req('/api/theme-claims',{owner:'tingtong-test-1',name:'First Player',themeId:'real:tingtong'});
  assert.equal(first.status,200);
  const duplicate=await req('/api/theme-claims',{owner:'tingtong-test-2',name:'Second Player',themeId:'real:tingtong'});
  assert.equal(duplicate.status,400);
  assert.match(duplicate.body.error,/already claimed/i);
  const release=await req('/api/theme-claims',{owner:'tingtong-test-1',name:'First Player',themeId:''});
  assert.equal(release.status,200);
  const second=await req('/api/theme-claims',{owner:'tingtong-test-2',name:'Second Player',themeId:'real:tingtong'});
  assert.equal(second.status,200);
});

test('optional profile photos cannot block host/player registration or starting a room',async()=>{
 const room=await req('/api/rooms',{capacity:6,auto:false,categories:['General Knowledge'],rounds:[{mode:'classic',count:1}]});
 const {code,hostToken}=room.body;
 const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a/1sAAAAASUVORK5CYII=';
 const profiles=[
  {name:'Host',photo:'data:image/jpeg;base64,'+'/9j/'+ 'A'.repeat(44000),avatar:2},
  {name:'Guest',photo:png,avatar:3},
  {name:'Old profile',photo:'data:image/png;base64,AAAA',avatar:4},
  {name:'Unsafe URL',photo:'https://example.com/photo.png',avatar:5},
  {name:'Malformed type',photo:{bad:true},avatar:6},
 ];
 for(const profile of profiles){
  const joined=await req('/api/rooms/'+code+'/join',profile);
  assert.equal(joined.status,201,JSON.stringify(joined.body));
  const player=joined.body.state.players.find(p=>p.name===profile.name);
  assert.equal(player.photo,profile.name==='Guest'?png:'');
  assert.equal(player.avatar,profile.avatar);
  assert.ok(joined.body.token);
 }
 const started=await req('/api/rooms/'+code+'/host',{action:'start'},hostToken);
 assert.equal(started.status,200);
 assert.equal(started.body.players.length,5);
 assert.notEqual(started.body.phase,'lobby');
});
