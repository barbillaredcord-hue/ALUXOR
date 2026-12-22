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
export default function IntegrationsSettings({activeWorkspaceId,canManage}){
 const [code,setCode]=useState(''),[data,setData]=useState(null),[quoteData,setQuoteData]=useState(null),[pending,setPending]=useState(false),[message,setMessage]=useState('');
 const alive=useRef(true),generation=useRef(0),active=useRef(activeWorkspaceId);
 useEffect(()=>{alive.current=true;active.current=activeWorkspaceId;generation.current++;setCode('');setData(null);setQuoteData(null);setPending(false);setMessage('');return()=>{alive.current=false;generation.current++}},[activeWorkspaceId]);
 async function call(action,extras={},reload=false){
  if(pending||!canManage||!activeWorkspaceId)return;const id=++generation.current,workspace=activeWorkspaceId,token=code.trim();setPending(true);setMessage('Consultando…');
  const guarded=()=>alive.current&&generation.current===id&&active.current===workspace;
  try{
   const result=await requestBridge({supabase,workspaceId:workspace,bridgeToken:token,action,...extras});
   if(!guarded())return;
   if(action==='bridge-list')setData(result);
   if(action==='bridge-quote-list')setQuoteData(result);
   if(reload){const refreshAction=action==='bridge-quote-import'?'bridge-quote-list':'bridge-list';const fresh=await requestBridge({supabase,workspaceId:workspace,bridgeToken:token,action:refreshAction});if(!guarded())return;if(refreshAction==='bridge-list')setData(fresh);else setQuoteData(fresh)}
   setMessage(result.notice||'Conexión verificada');
  }catch(err){if(guarded()){setData(null);setQuoteData(null);setMessage(err.message||'No se pudo conectar')}}
  finally{if(guarded())setPending(false)}
 }
 function disconnect(){generation.current++;setCode('');setData(null);setQuoteData(null);setPending(false);setMessage('Código retirado de esta sesión; puedes revocarlo en BRavo.')}
 if(!canManage||!activeWorkspaceId)return <div className="settings-placeholder"><h3>Integraciones</h3><p>El puente requiere un propietario o administrador activo del workspace.</p></div>;
 return <div className="settings-placeholder">
  <h3>BRavo ERP Bridge</h3>
  <p>Vincula el proveedor de BRavo a este workspace. El código temporal no se almacena ni se comparte con otros usuarios.</p>
  <label>Identificador del workspace <input value={activeWorkspaceId} readOnly aria-label="Identificador del workspace" /></label>
  <button type="button" onClick={async()=>{try{await navigator.clipboard.writeText(activeWorkspaceId);setMessage('Identificador copiado')}catch{setMessage('Selecciona y copia el identificador manualmente')}}}>Copiar identificador</button>
  <p>En BRavo Business Center, genera un código para este identificador y comparte expresamente los proyectos.</p>
  <form onSubmit={e=>{e.preventDefault();call('bridge-list')}}>
   <label>Código temporal de BRavo <input type="password" autoComplete="off" minLength={43} maxLength={43} value={code} onChange={e=>{setCode(e.target.value);setData(null);setQuoteData(null)}} disabled={pending} required /></label>
   <button type="submit" disabled={pending||code.trim().length!==43}>Consultar proyectos</button>
   <button type="button" disabled={pending||code.trim().length!==43} onClick={()=>call('bridge-quote-list')}>Consultar solicitudes para cotizar</button>
   <button type="button" onClick={disconnect}>Desconectar</button>
  </form>
  <p role="status">{message}</p>
  {quoteData&&<><h4>Solicitudes de {quoteData.connection.name}</h4><p>Relaciona la cotización existente y prepara un borrador con su concepto, importe guardado y condiciones. Revísalo y envíalo desde BRavo. No modifica el ERP.</p>
   {quoteData.requests.map(request=><SharedRequest key={request.request_id} request={request} quotes={quoteData.erpQuotes} pending={pending} onImport={(r,externalQuoteId)=>{if(window.confirm('¿Relacionar esta cotización con la solicitud de '+quoteData.connection.name+' y preparar un borrador privado en BRavo?'))call('bridge-quote-import',{requestId:r.request_id,externalQuoteId,partnerId:quoteData.connection.partner_id,confirm:true},true)}}/>)}
   {!quoteData.requests.length&&<p>No hay solicitudes compartidas para cotizar. Compártelas desde BRavo Business Center.</p>}
  </>}
  {data&&<><h4>Proveedor conectado: {data.connection.name}</h4><p>Solo expedientes compartidos expresamente. La asociación no crea cotizaciones ni órdenes, ni modifica importes del ERP.</p>
    {data.projects.map(project=><SharedProject key={project.project_id} project={project} quotes={data.erpQuotes} pending={pending}
      onAssociate={(p,externalQuoteId)=>{if(window.confirm('¿Asociar esta cotización aceptada al expediente BRavo? El importe debe coincidir y el vínculo no se sustituye desde esta interfaz.'))call('bridge-associate',{projectId:p.project_id,externalQuoteId},true)}}
      onPublish={p=>{if(window.confirm('¿Publicar el estado actual de la orden de producción en el expediente BRavo? No confirma entrega ni cambia la etapa comercial.'))call('bridge-publish',{projectId:p.project_id,externalQuoteId:p.external_quote_id},true)}} />)}
    {!data.projects.length&&<p>No hay proyectos compartidos por este proveedor.</p>}
    {data.nextCursor&&<button type="button" disabled={pending} onClick={()=>call('bridge-list',{cursor:data.nextCursor})}>Siguiente página</button>}
    <button type="button" disabled={pending} onClick={()=>call('bridge-list')}>Volver al inicio / actualizar</button>
  </>}
 </div>
}
