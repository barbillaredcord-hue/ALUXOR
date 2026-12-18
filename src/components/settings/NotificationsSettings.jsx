import { useEffect, useState } from 'react';
import { checkAccess, getHistory, workflowUrl } from '../../lib/auth/availability';
import './availability.css';

const dateFormat = new Intl.DateTimeFormat('es-MX', {
  day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
});

export default function NotificationsSettings({ compact = false }) {
  const [refresh, setRefresh] = useState(0);
  const [access, setAccess] = useState(null);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const timeout = setTimeout(() => controller.abort(), 10000);
    setLoading(true);
    const current = checkAccess(controller.signal).catch(() => false).then(ok => {
      if (active) setAccess(previous => ({
        time: new Date(),
        ok,
        recovered: ok && previous?.ok === false,
      }));
    });
    const past = getHistory(controller.signal).catch(() => null).then(runs => {
      if (active) setHistory(runs);
    });
    Promise.all([current, past]).finally(() => {
      clearTimeout(timeout);
      if (active) setLoading(false);
    });
    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [refresh]);

  useEffect(() => {
    function update() {
      if (!document.hidden) setRefresh(value => value + 1);
    }
    const timer = setInterval(update, 5 * 60 * 1000);
    window.addEventListener('online', update);
    document.addEventListener('visibilitychange', update);
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', update);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);

  return (
    <section className="br-availability" aria-label="Estado del servicio">
      <h3>Estado del servicio</h3>
      <div role="status">
        {access && (
          <div className="br-check" data-ok={access.ok}>
            <strong>{access.ok
              ? (access.recovered ? 'Acceso recuperado' : 'Servicio de acceso disponible')
              : 'No se pudo verificar el acceso desde este dispositivo'}</strong>
            <time>{dateFormat.format(access.time)}</time>
          </div>
        )}
        <button type="button" disabled={loading} onClick={() => setRefresh(refresh + 1)}>
          {loading ? 'Comprobando…' : 'Comprobar ahora'}
        </button>
      </div>
      <h4>Revisiones de producción</h4>
      <p>Sitio, autenticación y base de datos. Los horarios de GitHub pueden variar.</p>
      {history?.length > 0 && Date.now() - Date.parse(history[0].time) > 15 * 60 * 1000 && (
        <p role="note"><strong>Historial pendiente de actualización.</strong> La última revisión completa tiene más de 15 minutos.</p>
      )}
      {history?.map(check => (
        <div className="br-check" data-ok={check.passed} key={check.id}>
          <span>{check.label}</span>
          <time dateTime={check.time}>{dateFormat.format(new Date(check.time))}</time>
        </div>
      ))}
      {!history && <p>No se pudo consultar el historial de GitHub.</p>}
      <a href={workflowUrl} target="_blank" rel="noreferrer">Ver historial completo</a>
      {!compact && (
        <>
          <h4>Avisos de fallos por correo</h4>
          <p>En la cuenta de GitHub que administra el monitor, selecciona Actions, activa Email y elige recibir solo los fallos. Activa los avisos de esa cuenta de correo en tu celular.</p>
          <a href="https://github.com/settings/notifications" target="_blank" rel="noreferrer">Configurar avisos en GitHub</a>
        </>
      )}
    </section>
  );
}
