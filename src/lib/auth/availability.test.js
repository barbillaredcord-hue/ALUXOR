import { expect, it } from 'vitest';
import { recentChecks } from './availability';

it('marca solo la primera revisión correcta después de un fallo', () => {
  const runs = ['success', 'success', 'cancelled', 'timed_out', 'failure', 'success']
    .map((conclusion, id) => ({ id, conclusion, status: 'completed' }));
  const checks = recentChecks([{ status: 'in_progress' }, ...runs]);
  expect(checks.map(check => check.label)).toEqual([
    'Correcto', 'Servicio recuperado', 'Falló la revisión', 'Falló la revisión', 'Correcto',
  ]);
});

it('respeta el antecedente aunque esté fuera de las cinco filas visibles', () => {
  const runs = Array.from({ length: 6 }, (_, id) => ({
    id, status: 'completed', conclusion: id === 5 ? 'failure' : 'success',
  }));
  expect(recentChecks(runs).at(-1).label).toBe('Servicio recuperado');
});
