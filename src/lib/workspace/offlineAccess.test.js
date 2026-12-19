import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { offlineAccess, rememberQuoteAccess } from './offlineAccess';

const session = { user: { id: 'user' }, expires_at: Date.now() / 1000 + 600 };
const membership = { user_id: 'user', workspace_id: 'shop', membership_status: 'active', role: 'sales' };
const shop = { id: 'shop', name: 'Taller' };

beforeEach(() => {
  const values = new Map();
  vi.stubGlobal('localStorage', {
    getItem: key => values.get(key),
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  });
  rememberQuoteAccess('user', shop, membership);
});
afterEach(() => vi.unstubAllGlobals());

it('solo permite reabrir el último taller de la misma sesión vigente', () => {
  expect(offlineAccess(session, 'shop')?.id).toBe('shop');
  expect(offlineAccess(session, 'other')).toBeNull();
  expect(offlineAccess({ ...session, user: { id: 'other' } }, 'shop')).toBeNull();
  expect(offlineAccess({ ...session, expires_at: 0 }, 'shop')).toBeNull();
  expect(offlineAccess(null, 'shop')).toBeNull();
});

it.each([{ role: 'viewer' }, { membership_status: 'revoked' }, { user_id: 'other' }])(
  'elimina el acceso al cambiar permisos %o', change => {
    rememberQuoteAccess('user', shop, { ...membership, ...change });
    expect(offlineAccess(session, 'shop')).toBeNull();
  }
);
