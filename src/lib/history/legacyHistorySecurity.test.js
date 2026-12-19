import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

function loadHandler() {
  const module = { exports: {} };
  const require = vi.fn(() => { throw new Error('Legacy storage must not be accessed'); });
  runInNewContext(readFileSync(new URL('../../../api/history.js', import.meta.url), 'utf8'), {
    module, require,
  });
  return { handler: module.exports, require };
}

describe('retired unscoped history endpoint', () => {
  it.each(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'])('rejects %s without any storage access', async method => {
    const { handler, require } = loadHandler();
    const request = new Proxy({ method }, {
      get(target, key) {
        if (key === 'method') return target.method;
        throw new Error('Retired endpoint must not read request data');
      },
    });
    const response = { setHeader: vi.fn(), end: vi.fn() };

    await handler(request, response);

    expect(response.statusCode).toBe(410);
    expect(response.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
    expect(response.setHeader).toHaveBeenCalledWith('Content-Type', 'application/json; charset=utf-8');
    expect(JSON.parse(response.end.mock.calls[0][0])).toEqual({
      error: 'Historial anterior retirado. Usa el historial de tu taller.',
    });
    expect(require).not.toHaveBeenCalled();
  });

  it('does not retain the unscoped client transport', () => {
    const historyEngine = readFileSync(new URL('../br-engine/history.js', import.meta.url), 'utf8');
    const quotesHook = readFileSync(new URL('../../hooks/useQuotes.js', import.meta.url), 'utf8');
    expect(historyEngine).not.toMatch(/VITE_HISTORY_API_URL|\/api\/history|requestHistory/);
    expect(quotesHook).not.toMatch(/requestHistory|saveHistoryRemote|recoverLegacyHistoryFromLocalStorage/);
  });
});
