import { useState, type FormEvent } from 'react';
import type { CareInventory, HistoryRecord } from '../types';
import Select from './ui/Select';

export default function CareHistoryForm({ formId, inventory, onAdd, onSaved }: {
  formId: string;
  inventory: CareInventory;
  onAdd: (record: Omit<HistoryRecord, 'id'>) => void | Promise<void>;
  onSaved: () => void;
}) {
  const [id, setId] = useState('');
  const [date, setDate] = useState('');
  const [percent, setPercent] = useState('');
  const [minutes, setMinutes] = useState('');
  const [completed, setCompleted] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    const care = inventory.cares.find(item => item.id === id);
    const timestamp = new Date(date);
    if (!care) { setError('Elige un cuidado.'); return; }
    if (!Number.isFinite(timestamp.getTime()) || timestamp.getTime() > Date.now()) {
      setError('Introduce una fecha y hora que no esté en el futuro.');
      return;
    }
    if (!completed && Number(minutes) <= 0) { setError('Introduce los minutos medidos.'); return; }
    const asset = inventory.assets.find(item => item.id === care.assetId);
    let space = inventory.spaces.find(item => item.id === (care.spaceId ?? asset?.spaceId));
    const label = asset?.name ?? space?.name ?? care.category;
    const spaceIds = new Set<string>();
    while (space && !spaceIds.has(space.id)) {
      spaceIds.add(space.id);
      space = inventory.spaces.find(item => item.id === space?.parentSpaceId);
    }
    setSaving(true);
    setError('');
    try {
      await onAdd({
        userId: care.userId, taskId: care.id, date: timestamp.toISOString(),
        createdAt: new Date().toISOString(), isCompletion: completed, duration: Number(minutes) / 60,
        completionPercent: completed && percent !== '' ? Number(percent) : undefined,
        taskSnapshotText: care.text, careContext: { category: care.category, label, spaceIds: [...spaceIds], assetId: asset?.id },
      });
      onSaved();
    } catch {
      setError('No se pudo guardar el registro. Inténtalo de nuevo.');
    } finally {
      setSaving(false);
    }
  }
  const field = 'min-w-0 w-full text-xs px-4 py-2 border border-border-line rounded-full bg-base text-text-main focus-visible:outline-primary';
  const label = 'flex min-w-0 flex-col gap-2 text-[10px] font-mono uppercase text-text-dim';
  return <form id={formId} onSubmit={submit} className="flex flex-col gap-4" aria-busy={saving}>
    <div className="grid gap-4 md:grid-cols-3">
      <div className={label}>
        <span>Cuidado</span>
        <Select ariaLabel="Cuidado" value={id} onChange={setId} className={field}
          options={[{ value: '', label: 'Elegir cuidado' }, ...inventory.cares.map(care => ({ value: care.id, label: care.category + ' · ' + care.text }))]} />
      </div>
      <label className={label}>Fecha y hora
        <input className={field} type="datetime-local" required value={date} onChange={e => setDate(e.target.value)} />
      </label>
      <label className={label}>Minutos medidos
        <input className={field} type="number" min={completed ? 0 : 1} required={!completed} value={minutes} onChange={e => setMinutes(e.target.value)} />
      </label>
    </div>
    <div className="flex flex-wrap items-center gap-4 border-t border-border-line/20 pt-4">
      <label className="flex items-center gap-2 text-xs font-semibold text-text-main">
        <input className="accent-primary" type="checkbox" checked={completed} onChange={e => setCompleted(e.target.checked)} /> Cerrar ejecución
      </label>
      {completed && <label className={label}>Pasos completados (%)
        <input className={field + ' max-w-24'} type="number" min={0} max={100} step={1} value={percent} onChange={event => setPercent(event.target.value)} />
      </label>}
    </div>
    {error && <p role="alert" className="text-xs text-text-main">{error}</p>}
  </form>;
}
