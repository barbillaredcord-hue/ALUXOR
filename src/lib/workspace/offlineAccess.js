import { canManageQuotes } from './permissions.js';

const key = 'br.lastQuoteAccess';

export function rememberQuoteAccess(userId, workspace, membership) {
  try {
    if (!workspace?.id || membership?.workspace_id !== workspace.id ||
        membership.user_id !== userId || membership.membership_status !== 'active' ||
        !canManageQuotes(membership.role)) {
      localStorage.removeItem(key);
      return;
    }
    localStorage.setItem(key, JSON.stringify({ userId, id: workspace.id, name: workspace.name }));
  } catch {
    // Storage may be unavailable in private browsing.
  }
}

export function offlineAccess(session, workspaceId) {
  if (!session?.user?.id || !(session.expires_at * 1000 > Date.now())) return null;
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    return saved?.id && saved.id === workspaceId && saved.userId === session.user.id ? saved : null;
  } catch {
    return null;
  }
}
