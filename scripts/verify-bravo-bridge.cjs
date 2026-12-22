const {test}=require('node:test');
const assert=require('node:assert/strict');
const {generateKeyPairSync,verify}=require('node:crypto');
const {createBridgeHandler,cents,quoteSnapshot}=require('../api/bravo-bridge.js');
const workspace='10000000-0000-4000-8000-000000000001',other='10000000-0000-4000-8000-000000000002',user='10000000-0000-4000-8000-000000000003',quote='10000000-0000-4000-8000-000000000004',project='10000000-0000-4000-8000-000000000005',order='10000000-0000-4000-8000-000000000006',provider='10000000-0000-4000-8000-000000000007';
const bosque='4d5f8b63-d49f-4a41-9e10-5a66ba211002',aluxor='4d5f8b63-d49f-4a41-9e10-5a66ba211001';
const code='a'.repeat(43),jwt='abc.def.ghi',sourceUpdated='2026-12-21T18:00:00.000Z',keys=generateKeyPairSync('ed25519');
const env={VITE_SUPABASE_URL:'https://supabase.example.invalid',VITE_SUPABASE_PUBLISHABLE_KEY:'public-test',BRAVO_PRIVATE_ERP_WORKSPACE_ID:workspace,BRAVO_ERP_SIGNING_PRIVATE_KEY:keys.privateKey.export({type:'pkcs8',format:'pem'})};
const header={origin:'https://erp.example.invalid',host:'erp.example.invalid','content-type':'application/json',authorization:'Bearer '+jwt};
const response=()=>({code:0,headers:{},setHeader(k,v){this.headers[k]=v},status(n){this.code=n;return this},json(body){this.body=body;return this}});
const row={workspace_id:workspace,id:quote,status:'Aceptada',total:'1999.99',folio:'ERP-1',product_name:'Prueba',deleted_at:null,version:2,form_data:{giro:'Carpintería',condiciones:'Instalación incluida',notasInternas:'PRIVATE'}};
function fixture(over={}){
 const calls=[],forward=[];
 const w=over.workspace||workspace,p=over.partner||bosque;
 const rows={
  workspace_members:[{workspace_id:w,user_id:user,role:over.role||'owner',membership_status:'active'}],
  workspaces:[{id:w,deleted_at:null}],
  quotes:[{...row,workspace_id:w},{...row,workspace_id:other,id:provider},{...row,id:project,form_data:{giro:'Vidriería'}}],
  production_orders:[{workspace_id:w,quote_id:quote,id:order,status:'Fabricando',updated_at:sourceUpdated,deleted_at:null}],
  ...(over.rows||{})
 };
 const createClient=(url,key,options)=>{
  assert.equal(url,env.VITE_SUPABASE_URL);assert.equal(key,env.VITE_SUPABASE_PUBLISHABLE_KEY);assert.equal(options.global.headers.Authorization,'Bearer '+jwt);
  return {auth:{getUser:async token=>{assert.equal(token,jwt);return over.invalidIdentity?{error:new Error('invalid')}:{data:{user:{id:user}}}}},from(table){
   calls.push(table);let data=rows[table].slice(),columns;
   const chain={select(s){columns=s.split(',');return chain},eq(k,v){data=data.filter(x=>x[k]===v);return chain},is(k,v){data=data.filter(x=>x[k]===v);return chain},order(){return chain},
    limit(n){return Promise.resolve({data:data.slice(0,n).map(x=>Object.fromEntries(columns.map(k=>[k,x[k]])))})},
    maybeSingle(){return Promise.resolve(data.length>1?{error:new Error('ambiguous')}:{data:data.length?Object.fromEntries(columns.map(k=>[k,data[0][k]])):null})}};
   return chain
  }};
 };
 const fetchImpl=async(url,opts)=>{
  assert.equal(url,'https://bravo-tan.vercel.app/api/business?bridge=2');assert.equal(opts.redirect,'error');assert.equal(Object.hasOwn(opts.headers,'Authorization'),false);assert.equal(Object.hasOwn(opts.headers,'Origin'),false);
  assert.ok(verify(null,Buffer.from('bravo-erp-v2\n'+opts.headers['X-Bravo-Erp-Time']+'\n'+opts.body),keys.publicKey,Buffer.from(opts.headers['X-Bravo-Erp-Signature'],'base64url')));
  const body=JSON.parse(opts.body);assert.equal(body.erpActorId,user);assert.match(body.erpNonce,/^[a-f0-9-]{36}$/);forward.push(body);
  const connection={workspace_id:w,partner_id:over.responsePartner||p,name:'Empresa',paired_at:sourceUpdated};
  return {ok:!over.upstreamStatus,status:over.upstreamStatus||200,json:async()=>['bridge-connections','bridge-pair','bridge-disconnect'].includes(body.action)?{ok:true,version:2,connections:[connection],workspaceMode:w===workspace?'private':'quote-only',partnerId:p}:{ok:true,version:1,connection,projects:[],requests:over.requests||[],nextCursor:null}};
 };
 const handler=createBridgeHandler({createClient,fetchImpl,env:over.env||env});
 const call=async(body,extra={})=>{const r=response();await handler({method:'POST',headers:{...header,...extra},body:{workspaceId:w,partnerId:p,...body}},r);return r};
 return {calls,forward,call,rows};
}
test('exact cents rejects invalid and oversized values',()=>{assert.equal(cents('1999.99'),199999);for(const n of ['1.001',-1,'1e9',0,'x',null,1.001,10000001])assert.throws(()=>cents(n))});
test('directory and pairing require active membership, same-origin and valid ERP identity',async()=>{
 const f=fixture();assert.equal((await f.call({action:'bridge-connections'},{origin:'https://evil.invalid'})).code,403);
 assert.equal((await f.call({action:'bridge-connections'},{authorization:'none'})).code,401);
 assert.equal((await fixture({invalidIdentity:true}).call({action:'bridge-connections'})).code,401);
 for(const role of ['viewer','sales','editor'])assert.equal((await fixture({role}).call({action:'bridge-connections'})).code,403);
 assert.equal((await f.call({action:'bridge-connections',workspaceId:other})).code,403);
 assert.equal((await fixture({rows:{workspaces:[]}}).call({action:'bridge-connections'})).code,403);
 assert.equal(f.forward.length,0);
});
test('pairing uses code once in signed payload; subsequent directory lookup has no code',async()=>{
 const f=fixture();let r=await f.call({action:'bridge-pair',pairingCode:code,confirm:true,erpActorId:provider});
 assert.equal(r.code,200);assert.equal(f.forward[0].pairingCode,code);assert.equal(f.forward[0].erpActorId,user);assert.equal(JSON.stringify(r.body).includes(code),false);
 r=await f.call({action:'bridge-connections'});assert.equal(r.code,200);assert.equal(Object.hasOwn(f.forward[1],'pairingCode'),false);assert.notEqual(f.forward[0].erpNonce,f.forward[1].erpNonce);
 assert.equal((await f.call({action:'bridge-pair',pairingCode:code})).code,400);
});
test('listing filters private ERP quotes by selected company even for accepted project association',async()=>{
 const f=fixture(),r=await f.call({action:'bridge-list'});assert.equal(r.code,200);assert.deepEqual(r.body.erpQuotes.map(q=>q.id),[quote]);assert.equal(r.headers['Cache-Control'],'no-store');assert.ok(!JSON.stringify(r.body).includes('PRIVATE'));
 assert.equal((await f.call({action:'bridge-associate',projectId:project,externalQuoteId:project})).code,404);
 const good=await f.call({action:'bridge-associate',projectId:project,externalQuoteId:quote,totalCents:1});assert.equal(good.code,200);assert.equal(f.forward.at(-1).totalCents,199999);
 assert.equal((await f.call({action:'bridge-associate',projectId:project,externalQuoteId:provider})).code,404);
 assert.equal((await fixture({responsePartner:aluxor}).call({action:'bridge-list'})).code,503);
});
test('external company cannot link or consult private workspace; external sales quote-only, cannot pair or publish',async()=>{
 const f=fixture({partner:provider});assert.equal((await f.call({action:'bridge-quote-list'})).code,403);assert.equal(f.forward.length,0);
 const ext=fixture({workspace:other,partner:provider,role:'sales',rows:{quotes:[{...row,workspace_id:other}]}});
 assert.equal((await ext.call({action:'bridge-connections'})).code,200);
 assert.equal((await ext.call({action:'bridge-quote-list'})).code,200);
 assert.equal((await ext.call({action:'bridge-pair',pairingCode:code,confirm:true})).code,403);
 assert.equal((await ext.call({action:'bridge-list'})).code,403);
 assert.equal((await fixture({workspace:other,partner:provider}).call({action:'bridge-publish'})).code,403);
});
test('quote import obtains canonical consolidated price and no private fields, rejects wrong giro and invalid records',async()=>{
 const f=fixture({requests:[{request_id:'BR-test',need:'Mueble'}]});
 const r=await f.call({action:'bridge-quote-list'});assert.equal(r.code,200);assert.deepEqual(r.body.erpQuotes.map(q=>q.id),[quote]);assert.ok(!JSON.stringify(r.body).includes('PRIVATE'));
 const imp=await f.call({action:'bridge-quote-import',requestId:'BR-test',externalQuoteId:quote,confirm:true,totalCents:1,items:[{price:1}]});assert.equal(imp.code,200);
 assert.equal(f.forward.at(-1).totalCents,199999);assert.equal(f.forward.at(-1).items[0].unitPrice,'1999.99');assert.ok(!JSON.stringify(f.forward.at(-1)).includes('PRIVATE'));
 assert.equal((await f.call({action:'bridge-quote-import',requestId:'BR-test',externalQuoteId:project,confirm:true})).code,404);
 assert.throws(()=>quoteSnapshot(row,aluxor,workspace,env));assert.throws(()=>quoteSnapshot({...row,status:'Cancelada'},bosque,workspace,env));
});
test('progress uses actual order, rejects wrong company and ambiguous orders',async()=>{
 const f=fixture();const r=await f.call({action:'bridge-publish',projectId:project,externalQuoteId:quote,totalCents:1,status:'delivered'});assert.equal(r.code,200);const p=f.forward[0];assert.equal(p.status,'fabricating');assert.equal(p.totalCents,199999);assert.equal(p.sourceUpdatedAt,sourceUpdated);assert.equal(p.sourceOrderId,order);
 assert.equal((await fixture({rows:{production_orders:[]}}).call({action:'bridge-publish',projectId:project,externalQuoteId:quote})).code,409);
});
test('client retrieves a fresh ERP session, no persisted pairing code, and matching uses original quote',async()=>{
 const {requestBridge,matchingQuotes}=await import('../src/lib/bravo-bridge/client.mjs');
 const data=await requestBridge({supabase:{auth:{getSession:async()=>({data:{session:{access_token:jwt}}})}},workspaceId:workspace,action:'bridge-connections',fetchImpl:async(url,opts)=>{assert.equal(url,'/api/bravo-bridge');assert.equal(opts.headers.Authorization,'Bearer '+jwt);assert.equal(Object.hasOwn(JSON.parse(opts.body),'pairingCode'),false);assert.equal(opts.cache,'no-store');return {ok:true,json:async()=>({ok:true})}}});assert.equal(data.ok,true);
 assert.deepEqual(matchingQuotes({total_cents:199999,imported_quote_id:quote},[{id:quote,total_cents:199999},{id:other,total_cents:199999}]).map(q=>q.id),[quote]);
});
