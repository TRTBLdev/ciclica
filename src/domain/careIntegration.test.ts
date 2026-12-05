import { expect, it } from 'vitest';
import { mergeInventory, validateInventory } from '../data/careInventory';
import { emptyInventory, readInventory } from './care';
import { blocksOnDate, resolveCareBlock } from './careBlocks';
import { writeLocalBatch, recoverLocalWrite } from '../data/storage';
import { calculateItemProgress } from './intentionProgress';
import type { CareBlock, HistoryRecord, Intention } from '../types';

it('resolves weekly reservations on Wednesdays and only uses moments applicable that day', () => {
  const block: CareBlock = { id: 'b', userId: 'u', name: 'Cocina', durationMinutes: 30,
    date: '2026-12-02', weekly: true, momentId: 'evening', createdAt: '2026-12-01' };
  const moments = [{ id: 'evening', hora: '17:00', text: 'Tarde', detalle: '', color: 'teal', weekdays: [3] }];
  expect(blocksOnDate([block], '2026-12-09')).toEqual([block]);
  expect(blocksOnDate([block], '2026-12-10')).toEqual([]);
  expect(resolveCareBlock(block, moments, '2026-12-09')).toEqual({ momentId: 'evening', time: '17:00' });
  expect(resolveCareBlock(block, moments, '2026-12-10')).toEqual({ momentId: undefined, time: undefined });
});

it('replays a vault write interrupted while persisting its collections', () => {
  const values = new Map<string, string>();
  let fail = true;
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (fail && key === 'history') throw new Error('interrupted');
      values.set(key, value);
    },
    removeItem: (key: string) => values.delete(key),
  };
  expect(() => writeLocalBatch('test', { inventory: { spaces: [] }, history: [] }, storage)).toThrow('interrupted');
  fail = false;
  recoverLocalWrite('test', storage);
  expect(values.get('inventory')).toBe('{"spaces":[]}');
  expect(values.get('history')).toBe('[]');
  expect(values.has('ciclica_local_pending_test')).toBe(false);
});

it('counts one execution when overlapping intention items match the same historical record', () => {
  const item = { id: 'parent', targetType: 'executions' as const, targetCount: 2,
    careTarget: { kind: 'space' as const, id: 'space', label: 'Cocina' } };
  const history: HistoryRecord[] = [{ id: 'record', taskId: 'care', userId: 'u', date: '2026-12-04',
    createdAt: '2026-12-04', isCompletion: true, careContext: { label: 'Cocina', category: 'HOME', spaceIds: ['space'] } }];
  const intentions: Intention[] = ['one', 'two'].map(id => ({
    id, userId: 'u', scale: 'quarter', createdAt: '2026-12-01', periodStart: '2026-12-01', periodEnd: '2026-12-31',
    items: [{ ...item, id, careTarget: { kind: 'care', id: 'care', label: 'Limpiar' } }],
    linkedItems: [{ parentItemId: item.id, childItemId: id, childIntentionId: id }],
  }));
  expect(calculateItemProgress(item, [], history, '2026-12-01', '2026-12-31', intentions).counter?.current).toBe(1);
});

it('keeps pre-inventory and v1 vaults compatible and preserves optional fields and logs across JSON export', () => {
  const decode = (value: unknown) => JSON.parse(JSON.stringify(value));
  expect(validateInventory(readInventory(decode({ tasks: [], history: [] })))).toEqual(emptyInventory());
  const base = { userId: 'u', category: 'HOME', createdAt: '2026-12-01' };
  const logs = [{ id: 'log', date: base.createdAt, type: 'observacion' as const, text: 'Observación anterior' }];
  const space = { ...base, id: 'room', name: 'Sala', logs };
  const asset = { ...base, id: 'desk', name: 'Mesa', spaceId: 'room', kind: 'objeto' as const, status: 'activo' as const, logs };
  const care = { ...base, id: 'care', text: 'Limpiar', assetId: asset.id, intervalValue: 1, intervalUnit: 'días' as const };
  const v1 = { ...emptyInventory(), spaces: [space], assets: [asset], cares: [care] };
  expect(validateInventory(readInventory(decode(v1)))).toEqual(v1);
  const scheduled = { ...care, hora: '14:30', momentId: 'afternoon', quickTrack: true, updatedAt: '2026-12-04' };
  const merged = validateInventory(mergeInventory(v1, decode({ cares: [scheduled] })));
  expect(validateInventory(readInventory(decode(merged)))).toEqual({ ...v1, cares: [scheduled] });
  expect(validateInventory(mergeInventory(merged, decode(v1)))).toEqual(merged);
});
