import { useState, type FormEvent } from 'react';
import type { CareInventory, HistoryRecord } from '../types';
import { formatDateOnly } from '../domain/recurrenceProgress';

export default function CareHistoryForm({ inventory, onAdd }: {
  inventory: CareInventory; onAdd: (record: Omit<HistoryRecord, 'id'>) => void;
}) {
  const [id, setId] = useState('');
  const [date, setDate] = useState('');
  const [percent, setPercent] = useState('');
  const [minutes, setMinutes] = useState('');
  const [completed, setCompleted] = useState(true);
  const [saved, setSaved] = useState(false);
  function submit(event: FormEvent) {
    event.preventDefault();
    const care = inventory.cares.find(item => item.id === id);
    const timestamp = new Date(date);
    if (!care || !Number.isFinite(timestamp.getTime()) || timestamp.getTime() > Date.now()
      || (!completed && Number(minutes) <= 0)) return;
    const asset = inventory.assets.find(item => item.id === care.assetId);
    let space = inventory.spaces.find(item => item.id === (care.spaceId ?? asset?.spaceId));
    const label = asset?.name ?? space?.name ?? care.category;
    const spaceIds = new Set<string>();
    while (space && !spaceIds.has(space.id)) {
      spaceIds.add(space.id);
      space = inventory.spaces.find(item => item.id === space?.parentSpaceId);
    }
    onAdd({
      userId: care.userId, taskId: care.id, date: timestamp.toISOString(),
      createdAt: new Date().toISOString(), isCompletion: completed, duration: Number(minutes) / 60,
      completionPercent: completed && percent !== '' ? Number(percent) : undefined,
      taskSnapshotText: care.text, careContext: { category: care.category, label, spaceIds: [...spaceIds], assetId: asset?.id },
    });
    setSaved(true);
    setDate('');
    setMinutes('');
    setPercent('');
  }
  const field = 'border border-border-line bg-base px-2 py-1';
  if (!inventory.cares.length) return null;
  return <details className="px-4 py-3">
    <summary className="cursor-pointer">Registrar un cuidado anterior</summary>
    <form className="flex flex-wrap items-center gap-2 py-2" onSubmit={submit}>
      <select className={field} aria-label="Cuidado" value={id} required onChange={e => setId(e.target.value)}>
        <option value="">Elegir cuidado</option>
        {inventory.cares.map(care => <option key={care.id} value={care.id}>{care.category} · {care.text}</option>)}
      </select>
      <input className={field} aria-label="Fecha y hora" max={formatDateOnly(new Date()) + 'T23:59'} type="datetime-local" required value={date} onChange={e => {setDate(e.target.value); setSaved(false);}} />
      <input className={field} aria-label="Minutos medidos" placeholder="Minutos medidos" type="number" min={completed ? 0 : 1} required={!completed} value={minutes} onChange={e => setMinutes(e.target.value)} />
      <label><input type="checkbox" checked={completed} onChange={e => setCompleted(e.target.checked)} /> Cerrar ejecución</label>
            {completed && <label className="flex items-center gap-2">Pasos completados (%)
        <input className={field + ' w-20'} type="number" min={0} max={100} step={1} value={percent} onChange={event => setPercent(event.target.value)} />
      </label>}
      <button className={field}>Registrar</button>
      {saved && <span role="status">Registro guardado</span>}
    </form>
  </details>;
}
