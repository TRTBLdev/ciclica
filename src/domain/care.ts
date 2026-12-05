import type { Asset, CareInventory, CareItem, HistoryRecord, Space } from '../types';
import { formatDateOnly, parseDateOnly } from './recurrenceProgress';

export function emptyInventory(): CareInventory {
  return { spaces: [], assets: [], cares: [], careBlocks: [] };
}

export function readInventory(value: Record<string, unknown>): CareInventory {
  const result = emptyInventory();
  for (const key of Object.keys(result) as (keyof CareInventory)[]) {
    const entries = value[key];
    if (entries === undefined) continue;
    if (!Array.isArray(entries) || entries.some(entry => !entry || typeof entry.id !== 'string')) {
      throw new Error('Colección de Espacios y Activos inválida.');
    }
    Object.assign(result, { [key]: entries });
  }
  return result;
}

export function parseCareDate(value?: string): number {
  if (!value) return Number.NaN;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return Date.parse(value);
  const local = parseDateOnly(value);
  return formatDateOnly(local) === value ? local.getTime() : Number.NaN;
}

export function careMetrics(care: CareItem, history: HistoryRecord[], now: number) {
  const records = history.filter(record => record.careContext && record.taskId === care.id
    && Number.isFinite(Date.parse(record.date)) && Date.parse(record.date) <= now)
    .sort((a, b) => Date.parse(a.date) - Date.parse(b.date)
      || Number(!!a.isCompletion) - Number(!!b.isCompletion) || a.id.localeCompare(b.id));
  const declaredTime = parseCareDate(care.lastExecutedAt);
  let lastExecutedAt = Number.isFinite(declaredTime) && declaredTime <= now ? care.lastExecutedAt : undefined;
  let lastTime = lastExecutedAt ? declaredTime : Number.NEGATIVE_INFINITY;
  let hours = 0;
  const executions: number[] = [];
  for (const record of records) {
    if (Number.isFinite(record.duration) && record.duration! > 0) hours += record.duration!;
    if (record.isCompletion) {
      const time = Date.parse(record.date);
      if (time >= lastTime) {
        lastExecutedAt = record.date;
        lastTime = time;
      }
      if (hours > 0) executions.push(hours);
      hours = 0;
    }
  }

  const start = lastExecutedAt ? lastTime : Date.parse(care.createdAt);
  const spans = (care.pauseIntervals ?? []).map(interval => ({
    start: Math.max(start, Date.parse(interval.startedAt)),
    end: Math.min(now, interval.endedAt ? Date.parse(interval.endedAt) : now),
  })).filter(span => span.end > span.start).sort((a, b) => a.start - b.start);
  let pausedTime = 0;
  let end = start;
  for (const span of spans) {
    pausedTime += Math.max(0, span.end - Math.max(end, span.start));
    end = Math.max(end, span.end);
  }
  const days = care.intervalUnit === 'semanas' ? 7 : care.intervalUnit === 'meses' ? 30 : 1;
  const interval = care.intervalValue * days * 86_400_000;
  const ratio = Math.max(0, now - start - pausedTime) / interval;
  return {
    dueAt: start + pausedTime + interval,
    ratio,
    state: ratio < 0.75 ? 'Fresco' : ratio <= 1 ? 'Próximo' : 'Necesita atención',
    lastExecutedAt,
    daysSinceLastExecution: lastExecutedAt === undefined ? undefined :
      (Date.parse(formatDateOnly(new Date(now))) - Date.parse(formatDateOnly(new Date(lastTime)))) / 86_400_000,
    minutes: executions.length
      ? executions.reduce((sum, value) => sum + value, 0) * 60 / executions.length
      : care.estimatedMinutes,
  };
}

export function careOwnerFields(owner: Space | Asset) {
  return {
    category: owner.category,
    assetId: 'kind' in owner ? owner.id : undefined,
    spaceId: 'kind' in owner ? undefined : owner.id,
  };
}

export function duplicateCare(care: CareItem, owner: Space | Asset, date: string): CareItem {
  return {
    ...care, ...careOwnerFields(owner), id: crypto.randomUUID(), createdAt: date,
    updatedAt: undefined, lastExecutedAt: undefined, paused: undefined,
    pauseIntervals: undefined, quickTrack: undefined,
    checklist: care.checklist?.map(step => ({ ...step, id: crypto.randomUUID(), done: false })),
  };
}

export function getCareContext(care: CareItem, inventory: CareInventory) {
  const asset = inventory.assets.find(item => item.id === care.assetId);
  const owner = asset ?? inventory.spaces.find(item => item.id === care.spaceId);
  const path = new Set<string>();
  let id = care.spaceId ?? asset?.spaceId;
  while (id && !path.has(id)) {
    path.add(id);
    id = inventory.spaces.find(space => space.id === id)?.parentSpaceId;
  }
  return { category: care.category, spaceIds: [...path], assetId: asset?.id, label: owner?.name ?? care.category };
}

export function orderCares(cares: CareItem[], history: HistoryRecord[], now: number) {
  return cares.map(care => ({ care, ...careMetrics(care, history, now) }))
    .sort((a, b) => b.ratio - a.ratio
      || a.care.createdAt.localeCompare(b.care.createdAt) || a.care.id.localeCompare(b.care.id));
}

export function isCarePaused(care: CareItem, inventory: CareInventory): boolean {
  if (care.paused) return true;
  const asset = inventory.assets.find(item => item.id === care.assetId);
  if (asset?.status === 'pausado' || asset?.status === 'retirado') return true;
  const visited = new Set<string>();
  let id = care.spaceId ?? asset?.spaceId;
  while (id && !visited.has(id)) {
    visited.add(id);
    const space = inventory.spaces.find(item => item.id === id);
    if (space?.paused) return true;
    id = space?.parentSpaceId;
  }
  return false;
}

export function reconcileCarePauses(previous: CareInventory, next: CareInventory, date: string): CareInventory {
  return {
    ...next,
    cares: next.cares.map(care => {
      const old = previous.cares.find(item => item.id === care.id);
      const wasPaused = !!old && isCarePaused(old, previous);
      const paused = isCarePaused(care, next);
      if (wasPaused === paused) return care;
      const intervals = care.pauseIntervals ?? [];
      const pauseIntervals = paused ? [...intervals, { startedAt: date }]
        : intervals.map(interval => interval.endedAt ? interval : { ...interval, endedAt: date });
      return { ...care, pauseIntervals, updatedAt: date };
    }),
  };
}

export function closeCareRecord(inventory: CareInventory, record: HistoryRecord) {
  const care = inventory.cares.find(item => item.id === record.taskId);
  if (!care) throw new Error('El cuidado ya no está disponible.');
  const checklist = care.checklist ?? [];
  const completionPercent = checklist.length
    ? Math.round(checklist.filter(step => step.done).length / checklist.length * 100)
    : undefined;
  return {
    record: { ...record, isCompletion: true, completionPercent },
    inventory: { ...inventory, cares: inventory.cares.map(item => item.id !== care.id ? item : {
      ...care, updatedAt: record.createdAt, checklist: care.checklist?.map(step => ({ ...step, done: false })),
    }) },
  };
}
