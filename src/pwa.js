import { useEffect, useState } from 'react';

export async function registerServiceWorker() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return false;
  try {
    await navigator.serviceWorker.register('/service-worker.js', { updateViaCache: 'none' });
    await navigator.serviceWorker.ready;
    return true;
  } catch {
    return false;
  }
}

export function useOfflineStatus() {
  const [connected, setConnected] = useState(() => navigator.onLine);
  const [shellReady, setShellReady] = useState(false);
  useEffect(() => {
    const updateConnection = () => setConnected(navigator.onLine);
    window.addEventListener('offline', updateConnection);
    window.addEventListener('online', updateConnection);
    navigator.serviceWorker?.ready.then(() => setShellReady(true));
    return () => {
      window.removeEventListener('offline', updateConnection);
      window.removeEventListener('online', updateConnection);
    };
  }, []);
  return { connected, shellReady };
}
