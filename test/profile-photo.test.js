const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const E=require('../engine.js');
const app=fs.readFileSync(require.resolve('../app.js'),'utf8');
const helpers=app.slice(app.indexOf('function encodeProfilePhoto('),app.indexOf('function openPhotoCrop('));
const jpeg='data:image/jpeg;base64,/9j/'+ 'A'.repeat(1000);
function harness({old='',decode=true,encode}={}){
 let calls=[],saved=[],notices=[];
 const profile={name:'Host',photo:old,avatar:4};
 function canvas(){return {width:0,height:0,getContext(){return {fillRect(){},drawImage(){}}},toDataURL(type,quality){calls.push([this.width,quality]);return encode?encode(this.width,quality):jpeg}}}
 class Image{set src(value){queueMicrotask(()=>{if(decode){this.naturalWidth=600;this.naturalHeight=400;this.onload()}else this.onerror()})}}
 const context={E,profile,Image,document:{createElement:canvas},storage:{set(k,v){saved.push(v.photo)}},toast:s=>notices.push(s),setTimeout,clearTimeout};
 vm.createContext(context);vm.runInContext(helpers,context);
 return {...context,calls,saved,notices,canvas};
}
test('photo crop export reduces quality and dimensions until it satisfies server limits',()=>{
 let oversized='data:image/jpeg;base64,/9j/'+ 'A'.repeat(44000);
 let h=harness({encode:(size,q)=>size===256||q>.6?oversized:jpeg});
 assert.equal(h.encodeProfilePhoto(h.canvas()),jpeg);
 assert.ok(h.calls.some(([size])=>size<256));
 assert.equal(E.isProfilePhoto(jpeg),true);
});
test('an oversized saved portrait is decoded, compressed and persisted before joining',async()=>{
 let old='data:image/png;base64,iVBORw0KGgoA'+ 'A'.repeat(44000);
 let h=harness({old});await h.preparePlayerPhoto();
 assert.equal(h.profile.photo,jpeg);
 assert.deepEqual(h.saved,[jpeg]);
 assert.equal(h.notices.length,0);
});
test('an undecodable saved portrait uses the existing default avatar and saves the repair',async()=>{
 let h=harness({old:'data:image/png;base64,AAAA',decode:false});await h.preparePlayerPhoto();
 assert.equal(h.profile.photo,'');
 assert.equal(h.profile.avatar,4);
 assert.equal(h.profile.name,'Host');
 assert.deepEqual(h.saved,['']);
 assert.equal(h.notices.length,1);
});
test('valid saved photos are preserved without recompressing',async()=>{
 let h=harness({old:jpeg});await h.preparePlayerPhoto();
 assert.equal(h.profile.photo,jpeg);
 assert.equal(h.calls.length,0);
 assert.equal(h.saved.length,0);
});
