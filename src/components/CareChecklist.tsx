import React from 'react';
import { Check, GripVertical, Plus, X } from 'lucide-react';
import { Reorder, useDragControls } from 'motion/react';
import type { ChecklistItem } from '../types';

const control = 'inline-grid size-9 shrink-0 place-items-center rounded-full hover:bg-base-dim focus-visible:outline-primary disabled:opacity-50';

export function CareStepCheck({ step, disabled, onToggle }: {
  step: ChecklistItem; disabled?: boolean; onToggle: () => void;
}) {
  return <button type="button" className={control} aria-label={step.text} aria-pressed={step.done}
    disabled={disabled} onClick={onToggle}>
    <span className={'grid size-4 place-items-center rounded-full border ' + (step.done
      ? 'border-primary bg-primary/15 text-primary' : 'border-text-dim')}>
      {step.done && <Check size={12} aria-hidden="true" />}
    </span>
  </button>;
}

function EditableStep({ step, index, onText, onRemove, onKeyboardReorder }: {
  key?: string; step: ChecklistItem; index: number; onText: (text: string) => void;
  onRemove: () => void; onKeyboardReorder: (offset: number) => void;
}) {
  const drag = useDragControls();
  return <Reorder.Item value={step.id} dragControls={drag} dragListener={false}
    className="relative flex items-center gap-2 bg-base">
    <button type="button" className={control + ' touch-none cursor-grab text-text-dim active:cursor-grabbing'}
      aria-label={'Reordenar paso ' + (index + 1)} onPointerDown={event => drag.start(event)}
      onKeyDown={event => {
        if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
        event.preventDefault();
        onKeyboardReorder(event.key === 'ArrowUp' ? -1 : 1);
      }}><GripVertical size={16} /></button>
    <input className="min-w-0 flex-1 border-b border-border-line bg-transparent py-2 text-base text-text-main sm:text-sm"
      aria-label={'Paso ' + (index + 1)} value={step.text} onChange={event => onText(event.target.value)} />
    <button type="button" className={control + ' text-red-600 [.theme-kyoto-dusk_&]:text-red-400'}
      aria-label={'Quitar paso ' + (index + 1)} onClick={onRemove}><X size={16} /></button>
  </Reorder.Item>;
}

export function CareChecklistEditor({ steps, onChange }: {
  steps: ChecklistItem[]; onChange: (steps: ChecklistItem[]) => void;
}) {
  return <>
    <Reorder.Group axis="y" values={steps.map(step => step.id)} className="space-y-1"
      onReorder={ids => onChange(ids.map(id => steps.find(step => step.id === id)!))}>
      {steps.map((step, index) => <EditableStep key={step.id} step={step} index={index}
        onText={text => onChange(steps.map(item => item.id === step.id ? { ...item, text } : item))}
        onRemove={() => onChange(steps.filter(item => item.id !== step.id))}
        onKeyboardReorder={offset => {
          if (!steps[index + offset]) return;
          const reordered = [...steps];
          [reordered[index], reordered[index + offset]] = [reordered[index + offset], reordered[index]];
          onChange(reordered);
        }} />)}
    </Reorder.Group>
    <button type="button" className="inline-flex min-h-10 items-center gap-2 text-sm text-text-main"
      onClick={() => onChange([...steps, { id: crypto.randomUUID(), text: '', done: false }])}>
      <Plus size={15} />Añadir paso
    </button>
  </>;
}
