import { useState, type FormEvent } from 'react';
import { calculateItemProgress, summarizeIntentionProgress } from '../domain/intentionProgress';
import type { AppTask, CareInventory, CareTarget, Config, Intention, HistoryRecord } from '../types';

export default function CareIntentionForm({ inventory, config, onAdd, onUpdate, intentions, history, tasks }: {
  onUpdate: (id: string, changes: Partial<Intention>) => void;
  intentions: Intention[]; history: HistoryRecord[]; tasks: AppTask[];
  inventory: CareInventory; config: Config | null; onAdd: (intention: Omit<Intention, 'id'>) => void;
}) {
  const [metric, setMetric] = useState<'hours' | 'executions' | 'completion'>('hours');
  const [id, setId] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [goal, setGoal] = useState(1);
  const [editing, setEditing] = useState<{ intentionId: string; itemId: string }>();
  const [saved, setSaved] = useState(false);
  const options: (CareTarget & { category: string })[] = [
    ...inventory.spaces.map(item => ({ kind: 'space' as const, id: item.id, label: item.name, category: item.category })),
    ...inventory.assets.map(item => ({ kind: 'asset' as const, id: item.id, label: item.name, category: item.category })),
    ...inventory.cares.map(item => ({ kind: 'care' as const, id: item.id, label: item.text, category: item.category })),
  ];
  function submit(event: FormEvent) {
    event.preventDefault();
    const target = options.find(item => item.id === id);
    if (!config || !target || !start || !end || end < start || goal <= 0) return;
    const draft: Omit<Intention, 'id'> = {
      userId: config.userId, scale: 'quarter', periodStart: start, periodEnd: end,
      theme: target.label, createdAt: new Date().toISOString(),
      items: [{
        id: crypto.randomUUID(), targetType: metric, areaName: target.category,
        careTarget: { kind: target.kind, id: target.id, label: target.label },
        targetHours: metric === 'hours' ? goal : undefined,
        targetCount: metric === 'executions' ? goal : undefined,
      }],
    };
    if (editing) {
      const current = intentions.find(intention => intention.id === editing.intentionId);
      if (!current) return;
      onUpdate(current.id, {
        periodStart: start, periodEnd: end,
        items: current.items.map(item => item.id === editing.itemId ? { ...draft.items[0], id: item.id } : item),
      });
      setEditing(undefined);
    } else onAdd(draft);
    setSaved(true);
    setId('');
  }
  if (!options.length) return null;
  const field = 'border border-border-line bg-base px-2 py-1';
  return <details className="space-y-2 p-4">
    <summary className="cursor-pointer">Añadir intención de cuidado</summary>
    <form className="flex flex-wrap items-center gap-2" onSubmit={submit}>
      <select className={field} aria-label="Métrica" value={metric} onChange={e => {setMetric(e.target.value as typeof metric); setId(''); setSaved(false);}}>
        <option value="hours">Horas</option><option value="executions">Ejecuciones</option><option value="completion">Hito</option>
      </select>
      <select className={field} aria-label="Ficha de la intención" required value={id} onChange={e => {setId(e.target.value); setSaved(false);}}>
        <option value="">Elegir ficha</option>
        {options.filter(item => metric !== 'completion' || item.kind === 'care')
          .map(item => <option key={item.id} value={item.id}>{item.category} · {item.label}</option>)}
      </select>
      <input className={field} type="date" required aria-label="Inicio del período" value={start} onChange={e => setStart(e.target.value)} />
      <input className={field} type="date" required aria-label="Fin del período" min={start} value={end} onChange={e => setEnd(e.target.value)} />
      {metric !== 'completion' && <input className={field} required type="number" min={metric === 'hours' ? 0.1 : 1} step={metric === 'hours' ? 0.1 : 1} aria-label="Meta" value={goal} onChange={e => setGoal(Number(e.target.value))} />}
      <button className={field}>{editing ? 'Guardar cambios' : 'Añadir intención'}</button>
      {editing && <button type='button' className={field} onClick={() => {setEditing(undefined); setId('');}}>Cancelar</button>}
      {saved && <span role="status">Intención guardada</span>}
    </form>
    <ul className="divide-y divide-border-line">
      {intentions.flatMap(intention => intention.items.filter(item => item.careTarget).map(item => {
        const progress = summarizeIntentionProgress(calculateItemProgress(item, tasks, history, intention.periodStart, intention.periodEnd));
        return <li className="py-2" key={item.id}>{item.careTarget?.label} · {intention.periodStart} a {intention.periodEnd} · {progress.value} <button className="ml-2 text-primary underline" onClick={() => {
          setEditing({ intentionId: intention.id, itemId: item.id });
          setMetric(item.targetType === 'hours' || item.targetType === 'executions' ? item.targetType : 'completion');
          setId(item.careTarget?.id ?? '');
          setStart(intention.periodStart);
          setEnd(intention.periodEnd);
          setGoal(item.targetHours ?? item.targetCount ?? 1);
          setSaved(false);
        }}>Editar</button></li>;
      }))}
    </ul>
  </details>;
}
