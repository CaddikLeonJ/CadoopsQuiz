const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const app=fs.readFileSync(require.resolve('../app.js'),'utf8');
const source=app.slice(app.indexOf('function createProgress('),app.indexOf('async function roomThemeClaims('));
function harness(request){
 const button={disabled:false,textContent:'Create live room ↗',setAttribute(){}},error={innerHTML:''},notices=[];
 const context={busy:false,profile:{name:'Host'},draft:{hostPlays:true},page:'setup',backend:'https://test.invalid',session:null,state:null,request,app:{querySelector:()=>button},$:()=>error,readDraft(){},preparePlayerPhoto:async()=>{},toast:s=>notices.push(s),esc:s=>s,render(){},storage:{set(){}},window:{scrollTo(){}},setTimeout,clearTimeout,local:null,lastSpoken:'',answerSending:false};
 context.setSession=s=>context.session=s;
 vm.createContext(context);vm.runInContext(source,context);
 return {...context,ctx:context,button,error,notices};
}
test('room create disables duplicate submissions and re-enables after a failed attempt',async()=>{
 let reject,attempts=0;
 const h=harness(async()=>{attempts++;return new Promise((_,r)=>reject=r)});
 const pending=h.create();await Promise.resolve();
 assert.equal(h.button.disabled,true);assert.match(h.button.textContent,/Creating/);
 await h.create();assert.equal(attempts,1);
 reject(new Error('Network failed'));await pending;
 assert.equal(h.button.disabled,false);assert.match(h.error.innerHTML,/Network failed/);assert.equal(h.ctx.busy,false);
});
test('host can create a second room after the first one',async()=>{
 let n=0;const h=harness(async(path)=>path.endsWith('/join')?{token:'player',state:{code:'ROOM0'+n,players:[{}]}}:{code:'ROOM0'+(++n),hostToken:'host',state:{players:[]}});
 await h.create();assert.equal(h.ctx.state.code,'ROOM01');assert.equal(h.ctx.busy,false);
 h.ctx.page='setup';await h.create();assert.equal(h.ctx.state.code,'ROOM02');assert.equal(h.ctx.session.playerToken,'player');
});
test('if room creation succeeds but host join fails, the lobby is still recoverable',async()=>{
 const h=harness(async(path)=>{if(path.endsWith('/join'))throw Error('Join interrupted');return {code:'ROOM01',hostToken:'host',state:{code:'ROOM01',players:[]}}});
 await h.create();assert.equal(h.ctx.page,'room');assert.equal(h.ctx.session.hostToken,'host');assert.equal(h.ctx.session.playerToken,null);assert.match(h.notices[0],/Join as a player too/);assert.equal(h.ctx.busy,false);
});
