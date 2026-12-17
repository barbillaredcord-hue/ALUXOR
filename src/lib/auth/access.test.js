import { afterEach, expect, it, vi } from "vitest";
import { messageForAuthError, signInWithRetry } from "./access";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it.each([400, 401, 403, 429])("no reintenta un rechazo HTTP %i", async status => {
  const attempt = vi.fn().mockResolvedValue({ error: { status } });
  await signInWithRetry(attempt, vi.fn());
  expect(attempt).toHaveBeenCalledTimes(1);
});

it.each([503, 521])("limita los reintentos ante HTTP %i", async status => {
  vi.useFakeTimers();
  const attempt = vi.fn().mockResolvedValue({ error: { status } });
  const retry = vi.fn();
  const result = signInWithRetry(attempt, retry);
  await vi.runAllTimersAsync();
  expect((await result).error.status).toBe(status);
  expect(attempt).toHaveBeenCalledTimes(2);
  expect(retry).toHaveBeenCalledTimes(1);
});

it("recupera una conexión interrumpida en Safari", async () => {
  vi.useFakeTimers();
  const attempt = vi.fn().mockRejectedValueOnce(new TypeError("Load failed"))
    .mockResolvedValueOnce({ error: null });
  const result = signInWithRetry(attempt, vi.fn());
  await vi.runAllTimersAsync();
  expect((await result).error).toBeNull();
});

it("indica falta de conexión sin repetir la solicitud", async () => {
  vi.stubGlobal("navigator", { onLine: false });
  const attempt = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
  const result = await signInWithRetry(attempt, vi.fn());
  expect(messageForAuthError(result.error)).toMatch(/Sin conexión/);
  expect(attempt).toHaveBeenCalledTimes(1);
});
