import React, { useState } from 'react';
import { Edit2 } from 'lucide-react';
import type { CareItem } from '../types';
import { CareChecklistEditor, CareStepCheck } from './CareChecklist';

type CareFields = Pick<CareItem, 'notes' | 'checklist'>;

export default function OmnibarCareEditor({ care, onUpdate }: {
  key?: string; care: CareItem; onUpdate: (id: string, patch: Partial<CareFields>) => void;
}) {
  const [draft, setDraft] = useState<CareFields>();
  const checklist = care.checklist ?? [];
  const action = 'inline-flex min-h-9 items-center gap-1.5 px-2 text-xs text-text-main hover:bg-base-dim';

  return <section aria-label="Nota y pasos del cuidado" className="space-y-2 text-left">
    {draft ? <div className="space-y-2" onKeyDown={event => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      setDraft(undefined);
    }}>
      <label className="block text-xs text-text-dim">Nota del cuidado
        <textarea rows={2} value={draft.notes ?? ''} onChange={event => setDraft({ ...draft, notes: event.target.value })}
          className="block w-full border-b border-border-line bg-transparent py-2 text-base text-text-main sm:text-sm" />
      </label>
      <CareChecklistEditor steps={draft.checklist ?? []} onChange={steps => setDraft({ ...draft, checklist: steps })} />
      <div className="flex gap-2">
        <button type="button" className={action + ' bg-primary/15'} onClick={() => {
          onUpdate(care.id, {
            notes: draft.notes?.trim() || undefined,
            checklist: (draft.checklist ?? []).map(step => ({ ...step, text: step.text.trim() })).filter(step => step.text),
          });
          setDraft(undefined);
        }}>Guardar nota y pasos</button>
        <button type="button" className={action} onClick={() => setDraft(undefined)}>Cancelar</button>
      </div>
    </div> : <>
      {care.notes && <p className="whitespace-pre-wrap break-words text-sm text-text-dim">{care.notes}</p>}
      {checklist.length > 0 && <ul>{checklist.map(step => <li key={step.id} className="flex items-center gap-2 text-sm">
        <CareStepCheck step={step} onToggle={() => onUpdate(care.id, {
          checklist: checklist.map(item => item.id === step.id ? { ...item, done: !item.done } : item),
        })} />
        <span className={step.done ? 'text-text-dim line-through' : ''}>{step.text}</span>
      </li>)}</ul>}
      <button type="button" className={action}
        onClick={() => setDraft({ notes: care.notes, checklist: care.checklist })}>
        <Edit2 size={13} />Editar nota y pasos
      </button>
    </>}
  </section>;
}
