import { useState } from 'react';
import type { CareBlock, CareInventory, Config } from '../types';
import { formatDateOnly } from '../domain/recurrenceProgress';
import { getAllMoments } from '../domain/moments';
import { blocksOnDate, resolveCareBlock } from '../domain/careBlocks';

export function CareBlockList({ blocks, config, onChoose, date }: {
  blocks: CareBlock[]; config: Config | null; date?: string; onChoose: (spaceId?: string) => void;
}) {
  return <ul className="space-y-2">{blocks.map(block => {
    const resolved = resolveCareBlock(block, config?.separators, date ?? block.date);
    return <li className="flex flex-wrap items-center justify-between gap-2 border-b border-border-line py-2" key={block.id}>
      <span>{block.name} · {resolved.time || (resolved.momentId ? getAllMoments(config?.separators).find(moment => moment.id === resolved.momentId)?.text : 'Cuando pueda')} · {block.durationMinutes} min</span>
      <button className="text-primary" onClick={() => onChoose(block.spaceId)}>Elegir cuidado</button>
    </li>;
  })}</ul>;
}

export default function CareBlockEditor({ inventory, config, onUpdate, onChoose }: {
  inventory: CareInventory; config: Config | null;
  onUpdate: (next: CareInventory) => void; onChoose: (spaceId?: string) => void;
}) {
  const [date, setDate] = useState(() => formatDateOnly(new Date()));
  const [name, setName] = useState('');
  const [spaceId, setSpace] = useState('');
  const [momentId, setMoment] = useState('');
  const [time, setTime] = useState('16:00');
  const [weekly, setWeekly] = useState(false);
  const [minutes, setMinutes] = useState(30);
  const [editing, setEditing] = useState<string>();
  const moments = getAllMoments(config?.separators);
  const field = 'border border-border-line bg-base px-2 py-1';
  return <details className="space-y-4 border-b border-border-line p-4">
    <summary className="cursor-pointer">Reservas de cuidado</summary>
    <form className="flex flex-wrap items-center gap-2" onSubmit={event => {
      event.preventDefault();
      if (!config || !name.trim()) return;
      const previous = inventory.careBlocks.find(block => block.id === editing);
      const now = new Date().toISOString();
      const block: CareBlock = {
        id: previous?.id ?? crypto.randomUUID(), userId: config.userId, name: name.trim(), date,
        spaceId: spaceId || undefined, momentId: momentId || undefined,
        time: momentId ? undefined : time, weekly, durationMinutes: minutes,
        createdAt: previous?.createdAt ?? now, updatedAt: now,
      };
      onUpdate({ ...inventory, careBlocks: [...inventory.careBlocks.filter(item => item.id !== block.id), block] });
      setEditing(undefined);
      setName('');
    }}>
      <input className={field} required aria-label="Nombre de la reserva" value={name} onChange={e => setName(e.target.value)} />
      <input className={field} required aria-label="Fecha de la reserva" type="date" value={date} onChange={e => setDate(e.target.value)} />
      <select className={field} aria-label="Momento" value={momentId} onChange={e => setMoment(e.target.value)}>
        <option value="">Hora específica</option>{moments.map(moment => <option key={moment.id} value={moment.id}>{moment.text}</option>)}
      </select>
      {!momentId && <input className={field} required aria-label="Hora" type="time" value={time} onChange={e => setTime(e.target.value)} />}
      <select className={field} aria-label="Espacio de la reserva" value={spaceId} onChange={e => setSpace(e.target.value)}>
        <option value="">Elegir el espacio después</option>{inventory.spaces.map(space => <option key={space.id} value={space.id}>{space.name}</option>)}
      </select>
      <label><input type="checkbox" checked={weekly} onChange={e => setWeekly(e.target.checked)} /> Semanal</label>
      <input aria-label="Minutos previstos" className={field} type="number" min={1} required value={minutes} onChange={e => setMinutes(Number(e.target.value))} />
      <button className={field}>{editing ? 'Guardar cambios' : 'Reservar'}</button>
    </form>
    <CareBlockList date={date} blocks={blocksOnDate(inventory.careBlocks, date)} config={config} onChoose={onChoose} />
    <ul>{inventory.careBlocks.map(block => <li className="flex gap-3 py-1" key={block.id}>
      <span>{block.name} · {block.date}{block.weekly ? ' · Semanal' : ''}</span>
      <button onClick={() => {
        setEditing(block.id); setDate(block.date); setName(block.name); setSpace(block.spaceId || '');
        setMoment(block.momentId || ''); setTime(block.time || '16:00'); setWeekly(!!block.weekly);
        setMinutes(block.durationMinutes);
      }}>Editar</button>
      <button onClick={() => onUpdate({ ...inventory, careBlocks: inventory.careBlocks.filter(item => item.id !== block.id) })}>Eliminar reserva</button>
    </li>)}</ul>
  </details>;
}
