// Same-origin ERP proxy: authenticated user JWT + active workspace owner/admin, never service_role.
const TARGET='https://bravo-tan.vercel.app/api/business?bridge=1';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TOKEN=/^[A-Za-z0-9_-]{43}$/;
const STATUS_MAP=Object.freeze({'Pendiente':'pending','Programada':'pending','En corte':'cutting','Fabricando':'fabricating','Armado':'assembly','Listo':'ready','En instalación':'installing','Entregado':'delivered','Rechazado':'rejected'});
const fail=(status,message)=>Object.assign(new Error(message),{status});
const uuid=v=>typeof v==='string'&&UUID.test(v);
function cents(value){
 const n=typeof value==='number'||typeof value==='string'&&/^\d+(?:\.\d{1,2})?$/.test(value)?Number(value):NaN;
 const c=Math.round(n*100);if(!Number.isFinite(n)||Math.abs(n*100-c)>1e-6||!Number.isSafeInteger(c)||c<1||c>1e9)throw fail(409,'El importe del ERP no es válido');return c;
}
function createBridgeHandler({createClient,fetchImpl=globalThis.fetch,env=process.env}={}){
 return async function handler(req,res){
  res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
  try{
   if(req.method!=='POST'){res.setHeader('Allow','POST');throw fail(405,'Método no permitido')}
   if(typeof req.headers?.origin!=='string'||req.headers.origin!=='https://'+req.headers.host)throw fail(403,'Origen no autorizado');
   if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))throw fail(415,'Formato no permitido');
   const b=req.body;
   if(!b||typeof b!=='object'||Array.isArray(b)||Buffer.byteLength(JSON.stringify(b))>16384||!uuid(b.workspaceId)||!['bridge-list','bridge-associate','bridge-publish'].includes(b.action)||typeof b.bridgeToken!=='string'||!TOKEN.test(b.bridgeToken))throw fail(400,'Solicitud inválida');
   const auth=req.headers.authorization;
   if(typeof auth!=='string'||auth.length>8192||!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(auth))throw fail(401,'Inicia sesión en BRTuNegocio');
   const jwt=auth.slice(7),url=env.VITE_SUPABASE_URL,key=env.VITE_SUPABASE_PUBLISHABLE_KEY;
   if(!url||!key)throw fail(503,'Autenticación del ERP no configurada');
   const factory=createClient||((...args)=>require('@supabase/supabase-js').createClient(...args));
   const supabase=factory(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{headers:{Authorization:auth}}});
   const identity=await supabase.auth.getUser(jwt),user=identity.data?.user;
   if(identity.error||!user?.id)throw fail(401,'Sesión del ERP no válida');
   const membership=await supabase.from('workspace_members').select('role,membership_status').eq('workspace_id',b.workspaceId).eq('user_id',user.id).maybeSingle();
   if(membership.error||membership.data?.membership_status!=='active'||!['owner','admin'].includes(membership.data?.role))throw fail(403,'Solo propietarios y administradores activos del workspace');
   const workspace=await supabase.from('workspaces').select('id').eq('id',b.workspaceId).is('deleted_at',null).maybeSingle();
   if(workspace.error||!workspace.data)throw fail(403,'Workspace no disponible');
   let payload={action:b.action,workspaceId:b.workspaceId},erpQuotes;
   if(b.action==='bridge-list'){
    if(b.cursor!=null&&!uuid(b.cursor))throw fail(400,'Cursor inválido');
    payload.cursor=b.cursor??null;
    const rows=await supabase.from('quotes').select('id,folio,product_name,total').eq('workspace_id',b.workspaceId).eq('status','Aceptada').is('deleted_at',null).order('updated_at',{ascending:false}).limit(100);
    if(rows.error)throw fail(503,'No se pudieron consultar las cotizaciones del workspace');
    erpQuotes=(rows.data||[]).flatMap(q=>{try{return [{id:q.id,folio:q.folio,product_name:q.product_name,total_cents:cents(q.total)}]}catch{return []}});
   }else{
    if(!uuid(b.projectId)||!uuid(b.externalQuoteId))throw fail(400,'Proyecto o cotización inválidos');
    const result=await supabase.from('quotes').select('id,status,total').eq('workspace_id',b.workspaceId).eq('id',b.externalQuoteId).is('deleted_at',null).maybeSingle();
    if(result.error||!result.data||result.data.status!=='Aceptada')throw fail(404,'La cotización aceptada no pertenece al workspace');
    payload={...payload,projectId:b.projectId,externalQuoteId:result.data.id,totalCents:cents(result.data.total)};
    if(b.action==='bridge-publish'){
     const order=await supabase.from('production_orders').select('id,status,updated_at').eq('workspace_id',b.workspaceId).eq('quote_id',result.data.id).is('deleted_at',null).maybeSingle();
     if(order.error||!order.data)throw fail(409,'No hay una orden de producción activa vinculada');
     const state=STATUS_MAP[order.data.status],d=new Date(order.data.updated_at);
     if(!Object.hasOwn(STATUS_MAP,order.data.status)||!state||!Number.isFinite(+d)||!uuid(order.data.id))throw fail(409,'La orden no tiene un estado sincronizable');
     payload={...payload,status:state,sourceOrderId:order.data.id,sourceUpdatedAt:d.toISOString()};
    }
   }
   const upstream=await fetchImpl(TARGET,{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+b.bridgeToken},body:JSON.stringify(payload),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(12000)});
   if(!upstream.ok){
    const messages={400:'Solicitud de BRavo inválida',401:'Código de BRavo inválido, vencido o revocado',403:'Operación no autorizada',404:'Proyecto no compartido o importe diferente',409:'Vínculo existente o avance desactualizado'};
    throw fail(Object.hasOwn(messages,upstream.status)?upstream.status:503,messages[upstream.status]||'BRavo no disponible');
   }
   const data=await upstream.json();if(data?.ok!==true||data.version!==1)throw fail(503,'Respuesta incompatible de BRavo');
   if(b.action==='bridge-list'){
    if(data.connection?.workspace_id!==b.workspaceId||!uuid(data.connection?.partner_id)||!Array.isArray(data.projects)||data.projects.length>50)throw fail(503,'Respuesta incompatible de BRavo');
    return res.status(200).json({ok:true,version:1,connection:data.connection,projects:data.projects,nextCursor:data.nextCursor??null,erpQuotes});
   }
   return res.status(200).json({ok:true,version:1,notice:b.action==='bridge-publish'?'Avance enviado a BRavo':'Cotización asociada'});
  }catch(e){const status=[400,401,403,404,405,409,415,503].includes(e?.status)?e.status:503;return res.status(status).json({ok:false,error:status===503?'Integración ERP no disponible. Intenta nuevamente.':e.message})}
 };
}
module.exports=createBridgeHandler();
module.exports.createBridgeHandler=createBridgeHandler;
module.exports.cents=cents;
