import { beforeEach, describe, expect, it } from 'vitest';
import { OfflineQueue } from './offlineQueue.js';

function storageMock() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
  };
}

const QUOTE_ID = '11111111-1111-4111-8111-111111111111';

describe('idempotencia de la cola offline de cotizaciones', () => {
  beforeEach(() => { globalThis.localStorage = storageMock(); });

  it('consolida create + update por workspace y UUID conservando el payload más reciente', () => {
    OfflineQueue.enqueueOperation({
      type: 'create', workspaceId: 'ws', quoteId: QUOTE_ID, payload: { id: QUOTE_ID, folio: 'ALX-1', total: 1 },
    });
    OfflineQueue.enqueueOperation({
      type: 'update', workspaceId: 'ws', quoteId: QUOTE_ID, payload: { id: QUOTE_ID, folio: 'ALX-1', total: 2 },
      expectedVersion: 1,
    });
    expect(OfflineQueue.loadQueue()).toHaveLength(1);
    expect(OfflineQueue.loadQueue()[0]).toMatchObject({
      type: 'create', workspaceId: 'ws', quoteId: QUOTE_ID, payload: { folio: 'ALX-1', total: 2 },
    });
    expect(OfflineQueue.loadQueue()[0].payload.id).toBe(QUOTE_ID);
  });
});

describe('cotización sin conexión en dispositivos compartidos', () => {
  beforeEach(() => { globalThis.localStorage = storageMock(); });
  const operation = {
    type: 'create', workspaceId: 'ws', quoteId: QUOTE_ID, userId: 'uno',
    payload: { id: QUOTE_ID, total: 30 },
  };

  it('mantiene separados los pendientes de cada cuenta y taller', () => {
    OfflineQueue.enqueueOperation(operation);
    OfflineQueue.enqueueOperation({ ...operation, userId: 'dos', payload: { total: 42 } });
    expect(OfflineQueue.forAccount('ws', 'uno')[0].payload.total).toBe(30);
    expect(OfflineQueue.forAccount('ws', 'dos')[0].payload.total).toBe(42);
    expect(OfflineQueue.forAccount('otro', 'uno')).toEqual([]);
    expect(OfflineQueue.forAccount('ws', 'tres')).toEqual([]);
  });

  it('no muestra operaciones antiguas sin propietario al reabrir sin conexión', () => {
    OfflineQueue.enqueueOperation({ ...operation, userId: undefined });
    expect(OfflineQueue.forAccount('ws', 'uno', false)).toEqual([]);
    expect(OfflineQueue.forAccount('ws', 'uno')).toHaveLength(1);
  });

  it('avisa si se agota el espacio al editar y conserva la última versión guardada', () => {
    OfflineQueue.enqueueOperation(operation);
    localStorage.setItem = () => { throw new Error('Quota exceeded'); };
    expect(OfflineQueue.enqueueOperation({ ...operation, payload: { total: 45 } })).toBeNull();
    expect(OfflineQueue.loadQueue()[0].payload.total).toBe(30);
  });
});
