import { useEffect, useState } from 'react';
import { AuthService } from '../lib/auth/authService.js';

// Capture the callback before Supabase removes its fragment during initialization.
function readRecoveryToken() {
  const params = new URLSearchParams(globalThis.location?.hash?.slice(1));
  return params.get('type') === 'recovery' ? params.get('access_token') : null;
}

let recoveryToken = readRecoveryToken();

export default function useAuth({ refreshWorkspace }) {
  const [authSession, setAuthSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [recoveryUserId, setRecoveryUserId] = useState(null);
  const [signOutLoading, setSignOutLoading] = useState(false);

  useEffect(() => {
    let isMounted = true;

    const subscription = AuthService.onAuthStateChange((event, session) => {
      if (!isMounted) return;
      if (session && (event === 'PASSWORD_RECOVERY' ||
          (recoveryToken && recoveryToken === session.access_token))) {
        setRecoveryUserId(session.user.id);
      } else if (!session) {
        setRecoveryUserId(null);
      }
      recoveryToken = null;
      setAuthSession(session);
      setAuthLoading(false);
    });

    return () => {
      isMounted = false;
      subscription?.unsubscribe();
    };
  }, []);

  async function handleSignOut() {
    setSignOutLoading(true);
    refreshWorkspace({ error: '' });

    const { error } = await AuthService.signOut();

    if (error) {
      refreshWorkspace({ error: 'No fue posible cerrar la sesión. Intenta nuevamente.' });
      setSignOutLoading(false);
      return;
    }

    setAuthSession(null);
    refreshWorkspace({ reset: true });
    setSignOutLoading(false);
  }

  return {
    recovering: Boolean(recoveryUserId && recoveryUserId === authSession?.user?.id),
    finishRecovery: () => setRecoveryUserId(null),
    authSession,
    authLoading,
    signOutLoading,
    handleSignOut,
  };
}
