const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const secret=/^[A-Za-z0-9_-]{43}$/;
export async function requestBridge({supabase,workspaceId,pairingCode,action,projectId,externalQuoteId,cursor,partnerId,requestId,confirm,fetchImpl=globalThis.fetch}){
 if(!uuid.test(workspaceId)||(action==='bridge-pair'&&!secret.test(pairingCode)))throw new Error('Completa el código de vinculación y el workspace');
 const {data,error}=await supabase.auth.getSession();const access=data?.session?.access_token;
 if(error||!access)throw new Error('Inicia sesión de nuevo en BRTuNegocio');
 const response=await fetchImpl('/api/bravo-bridge',{method:'POST',headers:{Authorization:'Bearer '+access,'Content-Type':'application/json'},body:JSON.stringify({workspaceId,pairingCode,action,projectId,externalQuoteId,cursor,partnerId,requestId,confirm}),credentials:'same-origin',cache:'no-store',redirect:'error'});
 const result=await response.json();if(!response.ok||result.ok!==true)throw new Error(result.error||'No se pudo conectar con BRavo');
 return result;
}
export const money=cents=>new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN'}).format(Number(cents)/100);
export function matchingQuotes(project,quotes){
 return (Array.isArray(quotes)?quotes:[]).filter(q=>q.total_cents===Number(project.total_cents)&&(!project.imported_quote_id||q.id===project.imported_quote_id));
}
