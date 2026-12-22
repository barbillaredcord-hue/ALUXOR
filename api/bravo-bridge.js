// Same-origin ERP proxy. Every call rechecks live identity, membership and workspace.
const {sign,randomUUID}=require('node:crypto');
const TARGET='https://bravo-tan.vercel.app/api/business?bridge=2';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TOKEN=/^[A-Za-z0-9_-]{43}$/;
const COMPANIES=Object.freeze({'4d5f8b63-d49f-4a41-9e10-5a66ba211001':'Vidriería','4d5f8b63-d49f-4a41-9e10-5a66ba211002':'Carpintería'});
const privateWorkspace=env=>env.BRAVO_PRIVATE_ERP_WORKSPACE_ID||'0fa9e274-4612-41e8-b751-63a2c21fb84b';
const allowedWorkspace=(partner,workspace,env)=>Object.hasOwn(COMPANIES,partner)?workspace===privateWorkspace(env):workspace!==privateWorkspace(env);
const QUOTABLE=['Borrador','Pendiente','Enviada','En revisión','Aceptada'];
const STATUS_MAP=Object.freeze({'Pendiente':'pending','Programada':'pending','En corte':'cutting','Fabricando':'fabricating','Armado':'assembly','Listo':'ready','En instalación':'installing','Entregado':'delivered','Rechazado':'rejected'});
const fail=(status,message)=>Object.assign(new Error(message),{status});
const uuid=v=>typeof v==='string'&&UUID.test(v);
function cents(value){
 const n=typeof value==='number'||typeof value==='string'&&/^\d+(?:\.\d{1,2})?$/.test(value)?Number(value):NaN;
 const c=Math.round(n*100);if(!Number.isFinite(n)||Math.abs(n*100-c)>1e-6||!Number.isSafeInteger(c)||c<1||c>1e9)throw fail(409,'El importe del ERP no es válido');return c;
}
function companyQuote(q,partnerId,workspace,env){
 const giro=q?.form_data?.giro;
 return allowedWorkspace(partnerId,workspace,env)&&typeof giro==='string'&&giro.length>0&&giro.length<=80&&(!Object.hasOwn(COMPANIES,partnerId)||giro===COMPANIES[partnerId]);
}
function quoteSnapshot(q,partnerId,workspace=privateWorkspace(process.env),env=process.env){
 if(!q||!QUOTABLE.includes(q.status)||!companyQuote(q,partnerId,workspace,env)||!uuid(q.id))throw fail(404,'Cotización no disponible para esta empresa');
 const totalCents=cents(q.total);
 const description=typeof q.product_name==='string'?q.product_name.trim():'';
 const sourceFolio=typeof q.folio==='string'?q.folio.trim():'';
 const sourceVersion=Number(q.version);
 const terms=typeof q.form_data?.condiciones==='string'?q.form_data.condiciones.trim():'';
 const rawDays=Number(q.form_data?.vigencia),validityDays=Number.isInteger(rawDays)&&rawDays>=1&&rawDays<=30?rawDays:15;
 if(!description||description.length>180||!sourceFolio||sourceFolio.length>100||!Number.isInteger(sourceVersion)||sourceVersion<1||sourceVersion>2147483647||terms.length>1000||totalCents>99999999)throw fail(409,'Revisa el folio, concepto, importe, versión o condiciones de la cotización');
 return {externalQuoteId:q.id,partnerId,giro:q.form_data.giro,sourceFolio,sourceVersion,totalCents,terms,validityDays,items:[{description,unit:'proyecto',quantity:'1',unitPrice:(totalCents/100).toFixed(2)}]};
}
function createBridgeHandler({createClient,fetchImpl=globalThis.fetch,env=process.env}={}){
 return async function handler(req,res){
  res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
  try{
   if(req.method!=='POST'){res.setHeader('Allow','POST');throw fail(405,'Método no permitido')}
   if(typeof req.headers?.origin!=='string'||req.headers.origin!=='https://'+req.headers.host)throw fail(403,'Origen no autorizado');
   if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))throw fail(415,'Formato no permitido');
   const b=req.body;
   if(!b||typeof b!=='object'||Array.isArray(b)||Buffer.byteLength(JSON.stringify(b))>16384||!uuid(b.workspaceId)||!['bridge-connections','bridge-pair','bridge-disconnect','bridge-list','bridge-associate','bridge-publish','bridge-quote-list','bridge-quote-import'].includes(b.action))throw fail(400,'Solicitud inválida');
   const auth=req.headers.authorization;
   if(typeof auth!=='string'||auth.length>8192||!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(auth))throw fail(401,'Inicia sesión en BRTuNegocio');
   const jwt=auth.slice(7),url=env.VITE_SUPABASE_URL,key=env.VITE_SUPABASE_PUBLISHABLE_KEY,signingKey=env.BRAVO_ERP_SIGNING_PRIVATE_KEY;
   if(!url||!key||!signingKey)throw fail(503,'Integración ERP no configurada');
   const factory=createClient||((...args)=>require('@supabase/supabase-js').createClient(...args));
   const supabase=factory(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{headers:{Authorization:auth}}});
   const identity=await supabase.auth.getUser(jwt),user=identity.data?.user;
   if(identity.error||!uuid(user?.id))throw fail(401,'Sesión del ERP no válida');
   const membership=await supabase.from('workspace_members').select('role,membership_status').eq('workspace_id',b.workspaceId).eq('user_id',user.id).maybeSingle();
   const role=membership.data?.role,manager=['owner','admin'].includes(role),externalSales=role==='sales'&&b.workspaceId!==privateWorkspace(env)&&['bridge-connections','bridge-quote-list','bridge-quote-import'].includes(b.action);
   if(membership.error||membership.data?.membership_status!=='active'||(!manager&&!externalSales))throw fail(403,'No tienes autorización para esta acción del workspace');
   const workspace=await supabase.from('workspaces').select('id').eq('id',b.workspaceId).is('deleted_at',null).maybeSingle();
   if(workspace.error||!workspace.data)throw fail(403,'Workspace no disponible');
   let payload={action:b.action,workspaceId:b.workspaceId,erpActorId:user.id,erpNonce:randomUUID()};
   if(b.action==='bridge-pair'){
    if(typeof b.pairingCode!=='string'||!TOKEN.test(b.pairingCode)||b.confirm!==true)throw fail(400,'Confirma el código temporal de vinculación');
    payload.pairingCode=b.pairingCode;payload.confirm=true;
   }else if(b.action!=='bridge-connections'){
    if(!uuid(b.partnerId)||!allowedWorkspace(b.partnerId,b.workspaceId,env))throw fail(403,'Empresa no autorizada para el workspace');
    payload.partnerId=b.partnerId;
    if(!Object.hasOwn(COMPANIES,b.partnerId)&&['bridge-associate','bridge-publish','bridge-list'].includes(b.action))throw fail(403,'Las empresas externas usan solamente el cotizador BRavo');
    if(b.action==='bridge-disconnect'){
     if(b.confirm!==true)throw fail(400,'Confirma la desvinculación');payload.confirm=true;
    }else if(b.action==='bridge-list'){
     if(b.cursor!=null&&!uuid(b.cursor))throw fail(400,'Cursor inválido');payload.cursor=b.cursor??null;
    }else if(b.action==='bridge-quote-list'){
     // Only list ERP quotes after BRavo validates the durable provider connection.
    }else if(b.action==='bridge-quote-import'){
     if(!uuid(b.externalQuoteId)||typeof b.requestId!=='string'||!b.requestId||b.requestId.length>100||b.confirm!==true)throw fail(400,'Confirma la cotización y solicitud');
     const row=await supabase.from('quotes').select('id,status,folio,product_name,total,version,form_data').eq('workspace_id',b.workspaceId).eq('id',b.externalQuoteId).is('deleted_at',null).maybeSingle();
     if(row.error||!row.data)throw fail(404,'Cotización no disponible para este workspace');
     payload={...payload,...quoteSnapshot(row.data,b.partnerId,b.workspaceId,env),requestId:b.requestId,confirm:true};
    }else{
     if(!uuid(b.projectId)||!uuid(b.externalQuoteId))throw fail(400,'Proyecto o cotización inválidos');
     const result=await supabase.from('quotes').select('id,status,total,form_data').eq('workspace_id',b.workspaceId).eq('id',b.externalQuoteId).is('deleted_at',null).maybeSingle();
     if(result.error||!result.data||result.data.status!=='Aceptada'||!companyQuote(result.data,b.partnerId,b.workspaceId,env))throw fail(404,'Cotización aceptada no disponible para esta empresa');
     payload={...payload,projectId:b.projectId,externalQuoteId:result.data.id,totalCents:cents(result.data.total)};
     if(b.action==='bridge-publish'){
      const order=await supabase.from('production_orders').select('id,status,updated_at').eq('workspace_id',b.workspaceId).eq('quote_id',result.data.id).is('deleted_at',null).maybeSingle();
      if(order.error||!order.data)throw fail(409,'No hay una orden de producción activa vinculada');
      const state=STATUS_MAP[order.data.status],d=new Date(order.data.updated_at);
      if(!Object.hasOwn(STATUS_MAP,order.data.status)||!state||!Number.isFinite(+d)||!uuid(order.data.id))throw fail(409,'La orden no tiene un estado sincronizable');
      payload={...payload,status:state,sourceOrderId:order.data.id,sourceUpdatedAt:d.toISOString()};
     }
    }
   }
   const body=JSON.stringify(payload),time=String(Date.now()),signature=sign(null,Buffer.from('bravo-erp-v2\n'+time+'\n'+body),signingKey).toString('base64url');
   const upstream=await fetchImpl(TARGET,{method:'POST',headers:{'Content-Type':'application/json','X-Bravo-Erp-Time':time,'X-Bravo-Erp-Signature':signature},body,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(12000)});
   if(!upstream.ok){
    const messages={400:'Solicitud de BRavo inválida',401:'Conexión o código inválido, vencido o revocado',403:'Operación no autorizada',404:'Proyecto o solicitud no disponible',409:'Vínculo existente, solicitud no disponible o versión desactualizada'};
    throw fail(Object.hasOwn(messages,upstream.status)?upstream.status:503,messages[upstream.status]||'BRavo no disponible');
   }
   const data=await upstream.json();if(data?.ok!==true)throw fail(503,'Respuesta incompatible de BRavo');
   if(['bridge-connections','bridge-pair','bridge-disconnect'].includes(b.action)){
    if(data.version!==2||!Array.isArray(data.connections)||data.connections.length>100||data.connections.some(c=>c.workspace_id!==b.workspaceId||!uuid(c.partner_id)||!allowedWorkspace(c.partner_id,b.workspaceId,env)))throw fail(503,'Respuesta incompatible de BRavo');
    if(!['private','quote-only','unlinked'].includes(data.workspaceMode))throw fail(503,'Modo de workspace inválido');
    return res.status(200).json({ok:true,version:2,connections:data.connections,workspaceMode:data.workspaceMode,partnerId:data.partnerId??null,notice:data.notice??null});
   }
   if(data.version!==1)throw fail(503,'Respuesta incompatible de BRavo');
   if(['bridge-quote-list','bridge-list'].includes(b.action)){
    if(data.connection?.workspace_id!==b.workspaceId||data.connection?.partner_id!==b.partnerId)throw fail(503,'Respuesta incompatible de BRavo');
    if(b.action==='bridge-quote-list'){
     if(!Array.isArray(data.requests)||data.requests.length>100)throw fail(503,'Respuesta incompatible de BRavo');
     const rows=await supabase.from('quotes').select('id,status,folio,product_name,total,version,form_data').eq('workspace_id',b.workspaceId).is('deleted_at',null).order('updated_at',{ascending:false}).limit(200);
     if(rows.error)throw fail(503,'No se pudieron consultar las cotizaciones del workspace');
     const erpQuotes=(rows.data||[]).flatMap(q=>{try{const x=quoteSnapshot(q,b.partnerId,b.workspaceId,env);return [{id:q.id,folio:x.sourceFolio,product_name:q.product_name,total_cents:x.totalCents,version:x.sourceVersion,status:q.status}]}catch{return []}});
     return res.status(200).json({ok:true,version:1,connection:data.connection,requests:data.requests,erpQuotes});
    }
    if(!Array.isArray(data.projects)||data.projects.length>50)throw fail(503,'Respuesta incompatible de BRavo');
    const rows=await supabase.from('quotes').select('id,folio,product_name,total,form_data').eq('workspace_id',b.workspaceId).eq('status','Aceptada').is('deleted_at',null).order('updated_at',{ascending:false}).limit(100);
    if(rows.error)throw fail(503,'No se pudieron consultar las cotizaciones del workspace');
    const erpQuotes=(rows.data||[]).flatMap(q=>{try{return companyQuote(q,b.partnerId,b.workspaceId,env)?[{id:q.id,folio:q.folio,product_name:q.product_name,total_cents:cents(q.total)}]:[]}catch{return []}});
    return res.status(200).json({ok:true,version:1,connection:data.connection,projects:data.projects,nextCursor:data.nextCursor??null,erpQuotes});
   }
   return res.status(200).json({ok:true,version:1,notice:b.action==='bridge-quote-import'?'Borrador importado; revísalo en BRavo antes de enviarlo':b.action==='bridge-publish'?'Avance enviado a BRavo':'Cotización asociada'});
  }catch(e){const status=[400,401,403,404,405,409,415,503].includes(e?.status)?e.status:503;return res.status(status).json({ok:false,error:status===503?'Integración ERP no disponible. Intenta nuevamente.':e.message})}
 };
}
module.exports=createBridgeHandler();
module.exports.createBridgeHandler=createBridgeHandler;
module.exports.cents=cents;
module.exports.quoteSnapshot=quoteSnapshot;
module.exports.companyQuote=companyQuote;
