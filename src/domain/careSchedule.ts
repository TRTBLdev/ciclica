import type { CareInventory, CareItem, HistoryRecord, Separator } from '../types';
import { careMetrics, isCarePaused } from './care';
import { getAllMoments } from './moments';
import { formatDateOnly, getIsoWeekday } from './recurrenceProgress';

export interface ScheduledCare {
  care: CareItem;
  date: string;
  time?: string;
  trigger?: string;
}

export function getScheduledCares(
  inventory: CareInventory, history: HistoryRecord[], separators: Separator[] | undefined, now: number,
): ScheduledCare[] {
  const moments = new Map(getAllMoments(separators).map(moment => [moment.id, moment]));
  const result: ScheduledCare[] = [];
  for (const care of inventory.cares) {
    const hour = care.hora && /^([01]\d|2[0-3]):[0-5]\d$/.test(care.hora) ? care.hora : undefined;
    const moment = care.momentId ? moments.get(care.momentId) : undefined;
    if ((!hour && !moment) || isCarePaused(care, inventory)) continue;

    const dueAt = careMetrics(care, history, now).dueAt;
    const date = new Date(Math.max(now, dueAt));
    if (!Number.isFinite(date.getTime())) continue;

    if (!hour && moment?.weekdays?.length) {
      for (let days = 0; days < 7 && !moment.weekdays.includes(getIsoWeekday(date)); days++) {
        date.setDate(date.getDate() + 1);
      }
      if (!moment.weekdays.includes(getIsoWeekday(date))) continue;
    }

    result.push({
      care, date: formatDateOnly(date),
      time: hour ?? (moment?.kind === 'time' ? moment.hora : undefined),
      trigger: !hour && moment?.kind === 'trigger' ? moment.text : undefined,
    });
  }
  return result;
}
