import type { CareBlock, Separator } from '../types';
import { getMomentsForDate } from './moments';
import { parseDateOnly } from './recurrenceProgress';

export function blocksOnDate(blocks: CareBlock[], date: string) {
  return blocks.filter(block => block.date === date || (block.weekly && block.date < date
    && parseDateOnly(block.date).getDay() === parseDateOnly(date).getDay()));
}

export function resolveCareBlock(block: CareBlock, separators: Separator[] | undefined, date: string) {
  const moment = getMomentsForDate(separators, date).find(candidate => candidate.id === block.momentId);
  return { momentId: moment?.id, time: block.momentId ? (moment?.kind === 'time' ? moment.hora : undefined) : block.time };
}
