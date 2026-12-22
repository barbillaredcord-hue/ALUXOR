const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createBridgeHandler,cents}=require('../api/bravo-bridge.js');
const workspace='10000000-0000-4000-8000-000000000001',other='10000000-0000-4000-8000-000000000002',user='10000000-0000-4000-8000-000000000003',quote='10000000-0000-4000-8000-000000000004',project='10000000-0000-4000-8000-000000000005',order='10000000-0000-4000-8000-000000000006',provider='10000000-0000-4000-8000-000000000007';
const bridgeToken='a'.repeat(43),jwt='abc.def.ghi',sourceUpdated='2026-12-21T18:00:00.000Z';
const env={VITE_SUPABASE_URL:'https://supabase.example.invalid',VITE_SUPABASE_PUBLISHABLE_KEY:'public-test'};
const header={origin:'https://erp.example.invalid',host:'erp.example.invalid','content-type':'application/json',authorization:'Bearer '+jwt};
const response=()=>({code:0,headers:{},setHeader(k,v){this.headers[k]=v},status(n){this.code=n;return this},json(body){this.body=body;return this}});
function fixture(over={}){
 const calls=[],forward=[];
 const rows={
  workspace_members:[{workspace_id:workspace,user_id:user,role:'owner',membership_status:'active'}],
  workspaces:[{id:workspace,deleted_at:null}],
  quotes:[{workspace_id:workspace,id:quote,status:'Aceptada',total:'1999.99',folio:'ERP-1',product_name:'Prueba',deleted_at:null},{workspace_id:other,id:provider,status:'Aceptada',total:1999.99,deleted_at:null}],
  production_orders:[{workspace_id:workspace,quote_id:quote,id:order,status:'Fabricando',updated_at:sourceUpdated,deleted_at:null}],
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
  assert.equal(url,'https://bravo-tan.vercel.app/api/business?bridge=1');assert.equal(opts.redirect,'error');assert.equal(opts.headers.Authorization,'Bearer '+bridgeToken);assert.equal(Object.hasOwn(opts.headers,'Origin'),false);
  const body=JSON.parse(opts.body);forward.push(body);
  return {ok:!over.upstreamStatus,status:over.upstreamStatus||200,json:async()=>({ok:true,version:1,connection:{workspace_id:workspace,partner_id:over.partnerId||provider,name:'Prueba'},projects:[],requests:over.requests||[],nextCursor:null})};
 };
 const handler=createBridgeHandler({createClient,fetchImpl,env});
 const call=async(body,extra={})=>{const r=response();await handler({method:'POST',headers:{...header,...extra},body:{workspaceId:workspace,bridgeToken,...body}},r);return r};
 return {calls,forward,call,rows};
}
test('exact cents, never accepts fractional cents, invalid and oversized values',()=>{
 assert.equal(cents('1999.99'),199999);assert.equal(cents(1999.99),199999);
 for(const n of ['1.001',-1,'1e9',0,'x',null,1.001,10000001])assert.throws(()=>cents(n));
});
test('same-origin authenticated active owner/admin and existing workspace required; no upstream access on denial',async()=>{
 const f=fixture();assert.equal((await f.call({action:'bridge-list'},{origin:'https://evil.invalid'})).code,403);
 assert.equal((await f.call({action:'bridge-list'},{authorization:'none'})).code,401);assert.equal(f.forward.length,0);
 assert.equal((await fixture({invalidIdentity:true}).call({action:'bridge-list'})).code,401);
 for(const role of ['viewer','sales','editor'])assert.equal((await fixture({rows:{workspace_members:[{workspace_id:workspace,user_id:user,role,membership_status:'active'}]}}).call({action:'bridge-list'})).code,403);
 assert.equal((await fixture({rows:{workspace_members:[{workspace_id:workspace,user_id:user,role:'admin',membership_status:'revoked'}]}}).call({action:'bridge-list'})).code,403);
 assert.equal((await f.call({action:'bridge-list',workspaceId:other})).code,403);
 assert.equal((await fixture({rows:{workspaces:[]}}).call({action:'bridge-list'})).code,403);
});
test('list returns only accepted local workspace quotes and does not echo credentials',async()=>{
 const f=fixture();const r=await f.call({action:'bridge-list'});assert.equal(r.code,200);assert.equal(r.body.erpQuotes.length,1);assert.equal(r.body.erpQuotes[0].id,quote);assert.equal(r.body.erpQuotes[0].total_cents,199999);assert.equal(JSON.stringify(r.body).includes(bridgeToken),false);assert.equal(r.headers['Cache-Control'],'no-store');assert.deepEqual(f.forward[0],{action:'bridge-list',workspaceId:workspace,cursor:null});
});
test('association uses scoped ERP quote and server-derived amount, rejects wrong tenant, draft and deleted records',async()=>{
 const f=fixture();let r=await f.call({action:'bridge-associate',projectId:project,externalQuoteId:quote,totalCents:1});assert.equal(r.code,200);assert.equal(f.forward[0].totalCents,199999);
 r=await f.call({action:'bridge-associate',projectId:project,externalQuoteId:provider});assert.equal(r.code,404);assert.equal(f.forward.length,1);
 for(const change of [{status:'Borrador'},{deleted_at:'2026-12-20'}]){
  const t=fixture({rows:{quotes:[{workspace_id:workspace,id:quote,status:'Aceptada',total:1999.99,deleted_at:null,...change}]}});
  assert.equal((await t.call({action:'bridge-associate',projectId:project,externalQuoteId:quote})).code,404);assert.equal(t.forward.length,0);
 }
});
test('progress publishes actual order state and timestamp, ignores spoofed amount/status/IDs, rejects no or ambiguous order',async()=>{
 const f=fixture();const r=await f.call({action:'bridge-publish',projectId:project,externalQuoteId:quote,status:'delivered',sourceOrderId:other,sourceUpdatedAt:'2000-01-01',totalCents:1});
 assert.equal(r.code,200);assert.deepEqual(f.forward[0],{action:'bridge-publish',workspaceId:workspace,projectId:project,externalQuoteId:quote,totalCents:199999,status:'fabricating',sourceOrderId:order,sourceUpdatedAt:sourceUpdated});
 for(const orders of [[],[{...f.rows.production_orders[0],status:'Inventado'}],[f.rows.production_orders[0],{...f.rows.production_orders[0],id:provider}]]){
  const t=fixture({rows:{production_orders:orders}});assert.equal((await t.call({action:'bridge-publish',projectId:project,externalQuoteId:quote})).code,409);assert.equal(t.forward.length,0);
 }
});
test('upstream auth/conflict failure reported without secrets; request client holds code only in body and uses same origin',async()=>{
 for(const status of [401,409,503]){const f=fixture({upstreamStatus:status});const r=await f.call({action:'bridge-list'});assert.equal(r.code,status);assert.equal(JSON.stringify(r.body).includes(bridgeToken),false)}
 const {requestBridge,matchingQuotes}=await import('../src/lib/bravo-bridge/client.mjs');
 const data=await requestBridge({supabase:{auth:{getSession:async()=>({data:{session:{access_token:jwt}}})}},workspaceId:workspace,bridgeToken,action:'bridge-list',fetchImpl:async(url,opts)=>{assert.equal(url,'/api/bravo-bridge');assert.equal(opts.headers.Authorization,'Bearer '+jwt);assert.equal(JSON.parse(opts.body).bridgeToken,bridgeToken);assert.equal(opts.cache,'no-store');return {ok:true,json:async()=>({ok:true})}}});assert.equal(data.ok,true);
 assert.deepEqual(matchingQuotes({total_cents:'199999'},[{id:quote,total_cents:199999},{id:other,total_cents:1}]).map(q=>q.id),[quote]);
});
test('quote import maps the confirmed pilot to the ERP giro; exports only customer-facing consolidated price',async()=>{
 const {quoteSnapshot}=require('../api/bravo-bridge.js');
 const bosque='4d5f8b63-d49f-4a41-9e10-5a66ba211002',aluxor='4d5f8b63-d49f-4a41-9e10-5a66ba211001';
 const q={id:quote,folio:'ERP-12',product_name:'Mueble',status:'Pendiente',total:3500,version:2,form_data:{giro:'Carpintería',vigencia:15,condiciones:'Instalación incluida',notasInternas:'PRIVATE',costoMaterialM2:10},client_phone:'PRIVATE'};
 assert.throws(()=>quoteSnapshot(q,aluxor));assert.throws(()=>quoteSnapshot({...q,status:'Cancelada'},bosque));
 const item=quoteSnapshot(q,bosque);assert.equal(item.totalCents,350000);assert.equal(item.items[0].unitPrice,'3500.00');assert.equal(item.sourceVersion,2);assert.ok(!JSON.stringify(item).includes('PRIVATE'));assert.equal(item.terms,'Instalación incluida');
 const f=fixture({rows:{quotes:[{...q,workspace_id:workspace,deleted_at:null}]}});
 const r=await f.call({action:'bridge-quote-import',requestId:'BR-test',partnerId:bosque,externalQuoteId:quote,confirm:true,totalCents:1,items:[{unitPrice:'1'}]});
 assert.equal(r.code,200);assert.equal(f.forward[0].totalCents,350000);assert.equal(f.forward[0].items[0].unitPrice,'3500.00');assert.equal((await f.call({action:'bridge-quote-import',requestId:'BR-test',partnerId:aluxor,externalQuoteId:quote,confirm:true})).code,404);
 assert.equal((await f.call({action:'bridge-quote-import',requestId:'BR-test',partnerId:bosque,externalQuoteId:provider,confirm:true})).code,404);
 const {matchingQuotes}=await import('../src/lib/bravo-bridge/client.mjs');
 assert.deepEqual(matchingQuotes({total_cents:350000,imported_quote_id:quote},[{id:other,total_cents:350000},{id:quote,total_cents:350000}]).map(x=>x.id),[quote]);
});

test('quote list follows upstream provider, excludes other giro, workspace and private data',async()=>{
 const partnerId='4d5f8b63-d49f-4a41-9e10-5a66ba211002';
 const q={id:quote,workspace_id:workspace,folio:'ERP-12',product_name:'Mueble',status:'Pendiente',total:3500,version:2,deleted_at:null,form_data:{giro:'Carpintería',notasInternas:'PRIVATE'}};
 const f=fixture({partnerId,requests:[{request_id:'BR-test',need:'Mueble'}],rows:{quotes:[q,{...q,id:other,form_data:{giro:'Vidriería'}},{...q,id:provider,workspace_id:other},{...q,id:project,deleted_at:'2026-12-21'}]}});
 const r=await f.call({action:'bridge-quote-list'});assert.equal(r.code,200);assert.equal(r.body.requests.length,1);assert.deepEqual(r.body.erpQuotes.map(x=>x.id),[quote]);assert.equal(JSON.stringify(r.body).includes('PRIVATE'),false);
});
