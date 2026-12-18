export const workflowUrl = 'https://github.com/barbillaredcord-hue/ALUXOR/actions/workflows/disponibilidad.yml';
const runsUrl = workflowUrl.replace('github.com/', 'api.github.com/repos/') + '/runs?branch=main&per_page=20';

export function recentChecks(runs) {
  const completed = runs.filter(run => run.status === 'completed'
    && ['success', 'failure', 'timed_out'].includes(run.conclusion));
  return completed.slice(0, 5).map((run, index) => {
    const previous = completed[index + 1];
    const passed = run.conclusion === 'success';
    const recovered = passed && previous && previous.conclusion !== 'success';
    return {
      id: run.id,
      time: run.updated_at,
      passed,
      label: recovered ? 'Servicio recuperado' : passed ? 'Correcto' : 'Falló la revisión',
    };
  });
}

export async function getHistory(signal) {
  const response = await fetch(runsUrl, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (!response.ok) throw new Error('Historial no disponible');
  return recentChecks((await response.json()).workflow_runs);
}

export async function checkAccess(signal) {
  const response = await fetch(import.meta.env.VITE_SUPABASE_URL + '/auth/v1/health', {
    headers: { apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY },
    credentials: 'omit',
    cache: 'no-store',
    signal,
  });
  return response.ok && Boolean((await response.json()).version);
}
