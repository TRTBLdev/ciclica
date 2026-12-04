import { describe, expect, it } from 'vitest';
import type { CareItem, HistoryRecord } from '../types';
import { careMetrics, closeCareRecord, emptyInventory, orderCares, readInventory } from './care';

const base = '2026-12-01T00:00:00.000Z';
const day = 86_400_000;
const care: CareItem = {
  id: 'care', userId: 'user', category: 'HOME', spaceId: 'space', text: 'Limpiar',
  intervalValue: 4, intervalUnit: 'días', createdAt: base, estimatedMinutes: 15,
};

function record(id: string, hours: number, isCompletion: boolean): HistoryRecord {
  return {
    id, userId: 'user', taskId: care.id, date: '2026-12-02T00:00:00.000Z', createdAt: base,
    duration: hours, isCompletion, careContext: { category: 'HOME', spaceIds: ['space'], label: 'Cocina' },
  };
}

describe('careMetrics', () => {
  it('uses the creation date and includes both boundaries in Próximo', () => {
    const now = Date.parse(base);
    expect(careMetrics(care, [], now + 2 * day).state).toBe('Fresco');
    expect(careMetrics(care, [], now + 3 * day).state).toBe('Próximo');
    expect(careMetrics(care, [], now + 4 * day).state).toBe('Próximo');
    expect(careMetrics(care, [], now + 4 * day + 1).state).toBe('Necesita atención');
  });

  it('subtracts overlapping pauses once', () => {
    const paused = { ...care, pauseIntervals: [
      { startedAt: '2026-12-02T00:00:00.000Z', endedAt: '2026-12-04T00:00:00.000Z' },
      { startedAt: '2026-12-03T00:00:00.000Z' },
    ] };
    expect(careMetrics(paused, [], Date.parse(base) + 5 * day).ratio).toBe(0.25);
  });

  it('averages the timed sessions only after a closure', () => {
    const history = [record('1', 12 / 60, false), record('2', 8 / 60, true)];
    expect(careMetrics(care, history.slice(0, 1), Date.parse(base) + 3 * day).minutes).toBe(15);
    expect(careMetrics(care, history, Date.parse(base) + 3 * day).minutes).toBeCloseTo(20);
  });
});

it('reads a legacy vault without inventory collections', () => {
  expect(readInventory({ tasks: [], history: [] })).toEqual({ spaces: [], assets: [], cares: [], careBlocks: [] });
});

it('stores the real checklist percentage and resets steps without changing their IDs', () => {
  const checklist = [
    { id: 'one', text: 'Mover sillas', done: true },
    { id: 'two', text: 'Barrer', done: true },
    { id: 'three', text: 'Guardar escoba', done: false },
  ];
  const inventory = { ...emptyInventory(), cares: [{ ...care, checklist }] };
  const next = closeCareRecord(inventory, record('close', 0.15, true));
  expect(next.record.completionPercent).toBe(67);
  expect(next.inventory.cares[0].checklist).toEqual(checklist.map(step => ({ ...step, done: false })));
  expect(inventory.cares[0].checklist).toEqual(checklist);
  expect(closeCareRecord({ ...emptyInventory(), cares: [care] }, record('old', 0, true)).record.completionPercent).toBeUndefined();
});

it('prioritizes the declared date, keeps it ahead of older closures and uses newer closures', () => {
  const now = new Date(2026, 11, 9, 10).getTime();
  const seeded = { ...care, lastExecutedAt: '2026-12-05', intervalValue: 3 };
  expect(orderCares([{ ...care, id: 'new', createdAt: new Date(now).toISOString() }, seeded], [], now)[0].state).toBe('Necesita atención');
  const earlier = careMetrics(seeded, [record('older', 0, true)], now);
  expect(earlier.daysSinceLastExecution).toBe(4);
  expect(earlier.minutes).toBe(care.estimatedMinutes);
  const later = { ...record('newer', 0, true), date: new Date(2026, 11, 8, 23, 59).toISOString() };
  expect(careMetrics(seeded, [later], now).daysSinceLastExecution).toBe(1);
  expect(careMetrics(seeded, [later], new Date(2026, 11, 8, 23, 59).getTime()).daysSinceLastExecution).toBe(0);
});

it('ignores impossible and future baseline dates and uses the creation date', () => {
  const now = new Date(2026, 11, 4, 12).getTime();
  for (const date of ['2026-11-31', '2026-12-05', undefined]) {
    const metrics = careMetrics({ ...care, lastExecutedAt: date, createdAt: new Date(now).toISOString() }, [], now);
    expect(metrics.ratio).toBe(0);
    expect(metrics.daysSinceLastExecution).toBeUndefined();
  }
});
