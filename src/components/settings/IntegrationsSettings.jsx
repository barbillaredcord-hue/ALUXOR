import { useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase/client.js';
import { requestBridge, money, matchingQuotes } from '../../lib/bravo-bridge/client.mjs';

const stageLabels={accepted:'Aceptado',planning:'Planeación',in_progress:'En ejecución',ready:'Listo para entrega',completed:'Completado'};
const erpLabels={pending:'Pendiente',cutting:'En corte',fabricating:'Fabricando',assembly:'Armado',ready:'Listo',installing:'En instalación',delivered:'Entregado',rejected:'Rechazado'};
function SharedProject({project,quotes,pending,onAssociate,onPublish}){
 const [selected,setSelected]=useState(project.imported_quote_id||'');
 const matching=matchingQuotes(project,quotes);
 return <article className="settings-placeholder" style={{margin:'12px 0',padding:'14px',border:'1px solid currentColor',borderRadius:'12px'}}>
  <h4>{project.need}</h4>{project.imported_quote_id&&!project.external_quote_id&&<p>La cotización original de BRTuNegocio está preseleccionada cuando se encuentra aceptada.</p>}
  <p>BRavo · Presupuesto {project.version} · {money(project.total_cents)} · {stageLabels[project.stage]||project.stage}</p>
  <details><summary>Conceptos aceptados</summary><ul>{project.items.map((item,i)=><li key={i}>{item.description} · {item.quantity_milli/1000} {item.unit} · {money(item.amount_cents)}</li>)}</ul></details>
  {project.external_quote_id?<><p>Cotización ERP vinculada: {quotes.find(q=>q.id===project.external_quote_id)?.folio||project.external_quote_id}</p><p>Último avance publicado: {erpLabels[project.erp_status]||'Sin sincronizar'}</p>{!project.delivery_confirmed_at&&<button type="button" disabled={pending} onClick={()=>onPublish(project)}>Sincronizar avance de producción</button>}</>:
   project.delivery_confirmed_at?<p>Expediente cerrado; no se permiten nuevos vínculos.</p>:<>
    <label>Cotización aceptada del ERP con el mismo importe <select value={selected} onChange={e=>setSelected(e.target.value)} disabled={pending}>
     <option value="">Seleccionar cotización</option>{matching.map(q=><option key={q.id} value={q.id}>{q.folio} · {q.product_name} · {money(q.total_cents)}</option>)}
    </select></label>
    {!matching.length&&<p>No hay una cotización aceptada del mismo importe entre las últimas 100. Crea o revisa el presupuesto con el cotizador de BRTuNegocio.</p>}
    <button type="button" disabled={!matching.some(q=>q.id===selected)||pending} onClick={()=>onAssociate(project,selected)}>Asociar cotización</button>
   </>}
 </article>
}
function SharedRequest({request,quotes,pending,onImport}){
 const [selected,setSelected]=useState(request.external_quote_id||'');
 const available=quotes.filter(q=>!request.external_quote_id||q.id===request.external_quote_id);
 return <article className="settings-placeholder" style={{margin:'12px 0',padding:'14px',border:'1px solid currentColor',borderRadius:'12px'}}>
  <h4>{request.need}</h4><p>Folio BRavo: {request.request_id}</p>
  {request.external_quote_id&&<p>Borrador importado: {request.source_folio} · {money(request.total_cents)}</p>}
  <label>Cotización guardada de esta empresa <select value={selected} onChange={e=>setSelected(e.target.value)} disabled={pending}>
   <option value="">Seleccionar cotización</option>{available.map(q=><option key={q.id} value={q.id}>{q.folio} · {q.product_name} · {money(q.total_cents)}</option>)}
  </select></label>
  {!available.length&&<p>No hay cotizaciones disponibles del giro correspondiente entre las últimas 200 del workspace.</p>}
  <button type="button" disabled={pending||!available.some(q=>q.id===selected)} onClick={()=>onImport(request,selected)}>{request.external_quote_id?'Actualizar borrador en BRavo':'Relacionar y preparar presupuesto'}</button>
 </article>
}
export default function IntegrationsSettings({activeWorkspaceId,canManage,canUse=canManage,onOpenQuote,onWorkspaceMode}){
 const [code,setCode]=useState(''),[connections,setConnections]=useState([]),[selected,setSelected]=useState(''),[data,setData]=useState(null),[quoteData,setQuoteData]=useState(null),[pending,setPending]=useState(false),[message,setMessage]=useState('');
 const alive=useRef(true),generation=useRef(0),active=useRef(activeWorkspaceId);
 const privateWorkspace=activeWorkspaceId==='0fa9e274-4612-41e8-b751-63a2c21fb84b';
 useEffect(()=>{
  alive.current=true;active.current=activeWorkspaceId;const id=++generation.current;
  setCode('');setConnections([]);setSelected('');setData(null);setQuoteData(null);setPending(false);setMessage('');
  if(canUse&&activeWorkspaceId){
   setPending(true);
   requestBridge({supabase,workspaceId:activeWorkspaceId,action:'bridge-connections'}).then(r=>{
    if(alive.current&&generation.current===id){setConnections(r.connections);onWorkspaceMode?.(r.workspaceMode);setSelected(r.connections[0]?.partner_id||'');setMessage('Conexiones actualizadas')}
   }).catch(err=>{if(alive.current&&generation.current===id)setMessage(err.message)}).finally(()=>{if(alive.current&&generation.current===id)setPending(false)});
  }
  return()=>{alive.current=false;generation.current++};
 },[activeWorkspaceId,canUse]);
 async function call(action,extras={},reload=false){
  if(pending||!canUse||!activeWorkspaceId)return;
  const id=++generation.current,workspace=activeWorkspaceId,partnerId=selected;setPending(true);setMessage('Consultando…');
  const guarded=()=>alive.current&&generation.current===id&&active.current===workspace;
  try{
   const result=await requestBridge({supabase,workspaceId:workspace,action,partnerId,...extras});
   if(!guarded())return;
   if(['bridge-connections','bridge-pair','bridge-disconnect'].includes(action)){
    setConnections(result.connections);onWorkspaceMode?.(result.workspaceMode);setSelected(result.partnerId||result.connections.find(c=>c.partner_id===partnerId)?.partner_id||result.connections[0]?.partner_id||'');
    setData(null);setQuoteData(null);setCode('');
   }
   if(action==='bridge-list')setData(result);
   if(action==='bridge-quote-list')setQuoteData(result);
   if(reload){const refreshAction=action==='bridge-quote-import'?'bridge-quote-list':'bridge-list';const fresh=await requestBridge({supabase,workspaceId:workspace,action:refreshAction,partnerId});if(!guarded())return;if(refreshAction==='bridge-list')setData(fresh);else setQuoteData(fresh)}
   setMessage(result.notice||'Conexión verificada');
  }catch(err){if(guarded()){setData(null);setQuoteData(null);setMessage(err.message||'No se pudo conectar')}}
  finally{if(guarded())setPending(false)}
 }
 function choose(partnerId){setSelected(partnerId);setData(null);setQuoteData(null);setMessage('');}
 if(!canUse||!activeWorkspaceId)return <div className="settings-placeholder"><h3>Empresas BRavo</h3><p>El puente requiere un propietario o administrador activo del workspace.</p></div>;
 const company=connections.find(c=>c.partner_id===selected);
 return <div className="settings-placeholder">
  <h3>Empresas BRavo</h3>
  <p>{privateWorkspace?'ERP privado · conexiones independientes para ALUXOR y BosqueReal.':'Workspace independiente · una empresa BRavo por espacio. No tiene acceso al ERP privado.'}</p>
  <label>Identificador del workspace <input value={activeWorkspaceId} readOnly aria-label="Identificador del workspace" /></label>
  <button type="button" onClick={async()=>{try{await navigator.clipboard.writeText(activeWorkspaceId);setMessage('Identificador copiado')}catch{setMessage('Selecciona y copia el identificador manualmente')}}}>Copiar identificador</button>
  <h4>Empresas vinculadas ({connections.length})</h4>
  {connections.map(c=><button key={c.partner_id} type="button" disabled={pending} aria-pressed={c.partner_id===selected} onClick={()=>choose(c.partner_id)} style={{margin:'4px',fontWeight:c.partner_id===selected?'bold':'normal'}}>{c.name} · Conectada</button>)}
  <button type="button" disabled={pending} onClick={()=>call('bridge-connections')}>Actualizar conexiones</button>
  {canManage&&<details open={!connections.length}>
   <summary>Vincular empresa</summary>
   <p>Genera un código en BRavo Business Center para este identificador. Solo se utiliza una vez; las sesiones posteriores recuperan la conexión automáticamente.</p>
   <form onSubmit={e=>{e.preventDefault();if(window.confirm('¿Vincular permanentemente esta empresa al workspace indicado?'))call('bridge-pair',{pairingCode:code.trim(),confirm:true})}}>
    <label>Código de vinculación <input type="password" autoComplete="off" minLength={43} maxLength={43} value={code} onChange={e=>setCode(e.target.value)} disabled={pending} required /></label>
    <button type="submit" disabled={pending||code.trim().length!==43}>Activar conexión permanente</button>
   </form>
  </details>}
  <p role="status">{message}</p>
  {company&&<article className="settings-placeholder" style={{margin:'12px 0',padding:'14px',border:'1px solid currentColor',borderRadius:'12px'}}>
   <h4>{company.name}</h4><p>Conexión permanente activa · disponible al volver a iniciar sesión.</p>
   {onOpenQuote&&<button type="button" disabled={pending} onClick={()=>onOpenQuote(company)}>Abrir cotizador de esta empresa</button>}
   <button type="button" disabled={pending} onClick={()=>call('bridge-quote-list')}>Consultar solicitudes para cotizar</button>
   {privateWorkspace&&<button type="button" disabled={pending} onClick={()=>call('bridge-list')}>Consultar proyectos</button>}
   {canManage&&<button type="button" disabled={pending} onClick={()=>{if(window.confirm('¿Desvincular '+company.name+'? Se conserva el historial, pero deberá activarse con un código nuevo.'))call('bridge-disconnect',{confirm:true})}}>Desvincular empresa</button>}
  </article>}
  {quoteData&&<><h4>Solicitudes de {quoteData.connection.name}</h4><p>Relaciona una cotización guardada de esta empresa y prepara el borrador privado en BRavo.</p>
   {quoteData.requests.map(request=><SharedRequest key={request.request_id} request={request} quotes={quoteData.erpQuotes} pending={pending} onImport={(r,externalQuoteId)=>{if(window.confirm('¿Relacionar esta cotización y preparar un borrador privado en BRavo?'))call('bridge-quote-import',{requestId:r.request_id,externalQuoteId,confirm:true},true)}}/>)}
   {!quoteData.requests.length&&<p>No hay solicitudes compartidas para cotizar. Compártelas desde BRavo Business Center.</p>}
  </>}
  {data&&<><h4>Proyectos de {data.connection.name}</h4><p>Solo expedientes compartidos expresamente. No modifica importes del ERP.</p>
    {data.projects.map(project=><SharedProject key={project.project_id} project={project} quotes={data.erpQuotes} pending={pending}
      onAssociate={(p,externalQuoteId)=>{if(window.confirm('¿Asociar esta cotización aceptada al expediente BRavo?'))call('bridge-associate',{projectId:p.project_id,externalQuoteId},true)}}
      onPublish={p=>{if(window.confirm('¿Publicar el avance real de producción en BRavo?'))call('bridge-publish',{projectId:p.project_id,externalQuoteId:p.external_quote_id},true)}} />)}
    {!data.projects.length&&<p>No hay proyectos compartidos por esta empresa.</p>}
    {data.nextCursor&&<button type="button" disabled={pending} onClick={()=>call('bridge-list',{cursor:data.nextCursor})}>Siguiente página</button>}
    <button type="button" disabled={pending} onClick={()=>call('bridge-list')}>Actualizar proyectos</button>
  </>}
 </div>
}
