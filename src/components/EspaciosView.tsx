import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowLeft, BookOpen, Box, Check, CheckCircle2, ChevronDown, ChevronRight, Clock, Ellipsis, Folder, ListOrdered, Pencil, Plus, Repeat, Trash2 } from 'lucide-react';
import type { AppTask, Asset, CareItem, CareInventory, ChecklistItem, Config, HistoryRecord, PlaceSnapshot, RecurrenceUnit, Space } from '../types';
import { isCarePaused, orderCares, parseCareDate } from '../domain/care';
import { formatDateOnly } from '../domain/recurrenceProgress';
import CategoryBadge from './ui/CategoryBadge';
import TrackerIcon from './ui/TrackerIcon';
import Select from './ui/Select';

interface Props {
  tasks: AppTask[];
  initialTarget?: string;
  initialDetail?: string;
  activeCareId?: string;
  inventory: CareInventory;
  config: Config | null;
  history: HistoryRecord[];
  onUpdate: (next: CareInventory) => void;
  onHistory?: (id: string) => void;
  onAgenda?: () => void;
  onTask?: (task: AppTask) => void;
  onLinkedTask: (text: string, category: string, targetId: string, isAsset: boolean, projectId?: string) => void;
  onPlay: (id: string, context: PlaceSnapshot, text: string) => void;
  onCheck: (id: string, context: PlaceSnapshot, text: string) => void;
}

type Editor = { action: 'space' | 'asset' | 'care' | 'editCare' | 'edit' | 'move' | 'moveCare' | 'task' | 'note'; area: string; place?: Space | Asset; care?: CareItem };
const focus = 'focus-visible:outline-none focus-visible:border-text-main focus-visible:shadow-[inset_0_-1px_0_var(--text-main)]';
const field = 'min-h-11 w-full min-w-0 rounded-none border-0 border-b-2 border-border-line bg-transparent px-0 py-2 text-base text-text-main transition-colors focus:border-text-main sm:text-sm [.theme-kyoto-dusk_&]:[color-scheme:dark] ' + focus;
const fieldLabel = 'flex min-w-0 flex-col gap-1';
const caption = 'font-mono text-xs font-medium uppercase tracking-wider text-text-dim';
const formSection = 'space-y-3 border-t border-border-line/70 pt-4';
const filterField = 'min-h-11 border-b-2 text-base focus:border-text-main sm:text-sm ' + focus;
const button = 'inline-flex min-h-11 min-w-11 items-center gap-2 px-2 py-2 text-sm transition-colors hover:bg-base-dim focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50';
const careAction = button + ' justify-center rounded-full';
const primary = button + ' bg-primary/15 font-medium text-text-main [&>svg]:text-primary';
function navigationButton(selected: boolean, edge: 'bottom' | 'left') {
  const border = edge === 'bottom' ? 'border-b-2' : 'border-l-2';
  return [button, border, selected ? 'border-text-main font-semibold text-text-main' : 'border-transparent text-text-dim'].join(' ');
}

const editorTitles = { space: 'Nuevo espacio', asset: 'Añadir activo', care: 'Añadir cuidado', editCare: 'Editar cuidado', edit: 'Editar ficha', move: 'Mover ficha', moveCare: 'Mover cuidado', task: 'Crear tarea vinculada', note: 'Añadir observación' };

export default function EspaciosView({ tasks, initialTarget, initialDetail, activeCareId, inventory, config, history, onUpdate, onHistory, onAgenda, onTask, onCheck, onPlay, onLinkedTask }: Props) {
  const [bySpace, setBySpace] = useState(Boolean(initialDetail));
  const [detail, setDetail] = useState(initialDetail ?? '');
  const [filter, setFilter] = useState(initialTarget ?? '');
  const [area, setArea] = useState('');
  const [duration, setDuration] = useState('');
  const [editor, setEditor] = useState<Editor>();
  const [steps, setSteps] = useState<ChecklistItem[]>([]);
  const [removeCare, setRemoveCare] = useState<string>();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now);
  const categories = Object.keys(config?.areas ?? {});
  const places = [...inventory.spaces, ...inventory.assets];
  const selected = places.find(item => item.id === detail);
  const populated = new Set(places.map(place => place.category));
  const emptyAreas = categories.filter(key => !populated.has(key));
  const [expandedSpaces, setExpandedSpaces] = useState(() => path(selected && ('kind' in selected ? selected.spaceId : selected.parentSpaceId)));
  const selectedAsset = selected && 'kind' in selected ? selected : undefined;
  const selectedSpace = selected && !('kind' in selected) ? selected : undefined;

  useEffect(() => {
    const tick = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(tick);
  }, []);

  function path(id?: string) {
    const ids = new Set<string>();
    while (id && !ids.has(id)) {
      ids.add(id);
      id = inventory.spaces.find(space => space.id === id)?.parentSpaceId;
    }
    return [...ids];
  }

  function location(place: Space | Asset) {
    const ids = 'kind' in place ? path(place.spaceId) : path(place.id);
    const names = ids.reverse().map(id => inventory.spaces.find(space => space.id === id)?.name);
    return [place.category, ...names, ...('kind' in place ? [place.name] : [])].filter(Boolean).join(' › ');
  }

  function open(next?: Editor) {
    setError('');
    setConfirmDelete(false);
    setSteps(next?.care?.checklist ?? []);
    setEditor(next);
  }

  function select(id: string) {
    setDetail(id);
    const place = places.find(item => item.id === id);
    if (place) {
      const parents = path('kind' in place ? place.spaceId : place.parentSpaceId);
      setExpandedSpaces(previous => [...new Set([...previous, ...parents])]);
    }
    open();
  }

  function saveInventory(next: CareInventory) {
    try {
      onUpdate(next);
      return true;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'No se pudieron guardar los cambios.');
      return false;
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor || !config) return;
    const data = new FormData(event.currentTarget);
    const value = (name: string) => String(data.get(name) ?? '').trim();
    const { action, place } = editor;
    const date = new Date().toISOString();
    const item = { id: crypto.randomUUID(), userId: config.userId, category: editor.area, createdAt: date };
    const id = place?.id;
    const name = value('name');
    if (!name && action !== 'move' && action !== 'moveCare') return;
    let next = inventory;
    let nextDetail = detail;
    if (action === 'space') {
      next = { ...inventory, spaces: [...inventory.spaces, { ...item, name, parentSpaceId: id, logs: [] }] };
      nextDetail = item.id;
    } else if (action === 'asset') {
      next = { ...inventory, assets: [...inventory.assets, { ...item, name, spaceId: id, logs: [], ...assetFields(data) }] };
      nextDetail = item.id;
    } else if (action === 'care' || action === 'editCare') {
      const lastExecutedAt = value('lastExecutedAt');
      if (lastExecutedAt && (!Number.isFinite(parseCareDate(lastExecutedAt)) || lastExecutedAt > formatDateOnly(new Date()))) {
        setError('Elige una fecha válida, de hoy o anterior.');
        return;
      }
      const fields = {
        text: name,
        lastExecutedAt: lastExecutedAt || undefined,
        notes: value('notes') || undefined,
        intervalValue: Number(value('interval')), intervalUnit: value('unit') as RecurrenceUnit,
        estimatedMinutes: value('estimate') ? Number(value('estimate')) : undefined,
        checklist: steps.map(step => ({ ...step, text: step.text.trim() })).filter(step => step.text),
      };
      next = { ...inventory, cares: editor.care
        ? inventory.cares.map(care => care.id === editor.care?.id ? { ...care, ...fields, updatedAt: date } : care)
        : [...inventory.cares, {
          ...item, ...fields, assetId: place && 'kind' in place ? id : undefined,
          spaceId: place && !('kind' in place) ? id : undefined,
        }] };
    } else if (action === 'edit' && place) {
      next = 'kind' in place
        ? { ...inventory, assets: inventory.assets.map(asset => asset.id === id ? { ...asset, name, ...assetFields(data), updatedAt: date } : asset) }
        : { ...inventory, spaces: inventory.spaces.map(space => space.id === id ? { ...space, name, notes: value('notes'), updatedAt: date } : space) };
        } else if (action === 'moveCare' && editor.care) {
      const owner = places.find(candidate => candidate.id === value('parent'));
      if (!owner) return;
      next = { ...inventory, cares: inventory.cares.map(care => care.id === editor.care?.id ? {
        ...care, assetId: 'kind' in owner ? owner.id : undefined,
        spaceId: 'kind' in owner ? undefined : owner.id, updatedAt: date,
      } : care) };
    } else if (action === 'move' && place && 'kind' in place) {
      next = { ...inventory, assets: inventory.assets.map(asset => asset.id === id
        ? { ...asset, spaceId: value('parent') || undefined, updatedAt: date } : asset) };
    } else if (action === 'move') {
      next = { ...inventory, spaces: inventory.spaces.map(space => space.id === id
        ? { ...space, parentSpaceId: value('parent') || undefined, updatedAt: date } : space) };
    } else if (action === 'note' && place) {
      const log = { id: item.id, date, text: name, type: 'observacion' as const };
      next = 'kind' in place
        ? { ...inventory, assets: inventory.assets.map(asset => asset.id === id ? { ...asset, logs: [...asset.logs, log], updatedAt: date } : asset) }
        : { ...inventory, spaces: inventory.spaces.map(space => space.id === id ? { ...space, logs: [...space.logs, log], updatedAt: date } : space) };
    } else if (action === 'task' && place) {
      onLinkedTask(name, place.category, place.id, 'kind' in place, value('project') || undefined);
      open();
      return;
    }
    if (saveInventory(next)) {
      select(nextDetail);
      setNow(Date.now());
    }
  }

  const ordered = orderCares(inventory.cares, history, now);
  const relatedHistory = selected ? history.filter(record => {
    const place = record.careContext ?? record.linkedTarget;
    return place && (selectedAsset ? place.assetId === selectedAsset.id : !place.assetId && place.spaceIds[0] === detail);
  }) : [];
  const blockers: { name: string; id: string; open?: () => void }[] = selected ? [
    ...inventory.spaces.filter(space => space.parentSpaceId === detail).map(space => ({ name: space.name, id: space.id })),
    ...inventory.assets.filter(asset => asset.spaceId === detail).map(asset => ({ name: asset.name, id: asset.id })),
    ...inventory.cares.filter(care => care.spaceId === detail || care.assetId === detail).map(care => ({ name: care.text, id: '', open: () => open({ action: 'moveCare', area: care.category, care, place: selected }) })),
    ...inventory.careBlocks.filter(block => block.spaceId === detail).map(block => ({ name: 'Reserva: ' + block.name, id: '', open: onAgenda })),
    ...tasks.filter(task => !task.completed && (task.linkedSpaceId === detail || task.linkedAssetId === detail)).map(task => ({ name: 'Tarea: ' + task.text, id: '', open: onTask ? () => onTask(task) : undefined })),
    ...(selected.logs.length || relatedHistory.length ? [{ name: 'Registros de bitácora o historial', id: '' }] : []),
  ] : [];

  function renderBranch(key: string, parentId?: string, ancestors: string[] = []): ReactNode {
    const spaces = inventory.spaces.filter(space => space.category === key && space.parentSpaceId === parentId && !ancestors.includes(space.id));
    const assets = inventory.assets.filter(asset => asset.category === key && asset.spaceId === parentId);
    if (!spaces.length && !assets.length) return null;
    return <ul className="space-y-1 border-l border-border-line pl-3">
      {spaces.map(space => {
        const expanded = expandedSpaces.includes(space.id);
        const hasChildren = inventory.spaces.some(child => child.parentSpaceId === space.id)
          || inventory.assets.some(asset => asset.spaceId === space.id);
        const Chevron = expanded ? ChevronDown : ChevronRight;
        return <li key={space.id}>
          <div className="flex items-center">
            {hasChildren && <button className={button} aria-expanded={expanded}
              aria-label={(expanded ? 'Plegar ' : 'Desplegar ') + space.name}
              onClick={() => setExpandedSpaces(previous => expanded ? previous.filter(id => id !== space.id) : [...previous, space.id])}>
              <Chevron size={14} />
            </button>}
            <button className={navigationButton(detail === space.id, 'left') + ' min-w-0 break-words text-left'} aria-current={detail === space.id ? 'true' : undefined}
              onClick={() => select(space.id)}><Folder size={16} />{space.name}</button>
          </div>
          {expanded && renderBranch(key, space.id, [...ancestors, space.id])}
        </li>;
      })}
      {assets.map(asset => <li key={asset.id}><button className={navigationButton(detail === asset.id, 'left') + ' min-w-0 break-words text-left'} aria-current={detail === asset.id ? 'true' : undefined} onClick={() => select(asset.id)}><Box size={16} />{asset.name}</button></li>)}
    </ul>;
  }

  function careRows(inDetail: boolean) {
    const visible = ordered.filter(({ care, minutes }) => {
      if (inDetail) return care.assetId === detail || care.spaceId === detail;
      const asset = inventory.assets.find(item => item.id === care.assetId);
      return !isCarePaused(care, inventory) && (!area || care.category === area)
        && (!filter || filter === asset?.id || path(care.spaceId ?? asset?.spaceId).includes(filter))
        && (!duration || (minutes !== undefined && (duration === 'short' ? minutes <= 15 : duration === 'medium' ? minutes > 15 && minutes <= 30 : minutes > 30)));
    });
    if (!visible.length) return <p className="py-4 text-sm text-text-dim">No hay cuidados en esta vista.</p>;
    return <ul className="divide-y divide-border-line">{visible.map(({ care, daysSinceLastExecution, minutes, state }) => {
      const owner = places.find(item => item.id === (care.assetId ?? care.spaceId));
      const asset = inventory.assets.find(item => item.id === care.assetId);
      const paused = isCarePaused(care, inventory);
      const context = { category: care.category, spaceIds: path(care.spaceId ?? asset?.spaceId), assetId: asset?.id, label: owner?.name ?? care.category };
      const checklist = care.checklist ?? [];
      const done = checklist.filter(step => step.done).length;
      const updateCare = (changes: Partial<CareItem>) => saveInventory({
        ...inventory, cares: inventory.cares.map(item => item.id === care.id
          ? { ...item, ...changes, updatedAt: new Date().toISOString() } : item),
      });
      return <li key={care.id} className="py-3">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-2">
                <div className="min-w-0 flex-1">
          {checklist.length ? <details>
            <summary className="cursor-pointer py-2 font-medium">{care.text}</summary>
            <ul className="space-y-1">{checklist.map(step => <li key={step.id}><label className="flex min-h-11 items-center gap-3 text-sm">
              <input type="checkbox" checked={step.done} disabled={paused} onChange={event => updateCare({
                checklist: checklist.map(item => item.id === step.id ? { ...item, done: event.target.checked } : item),
              })} />{step.text}
            </label></li>)}</ul>
          </details> : <p className="font-medium">{care.text}</p>}
          <p className="text-sm text-text-dim">{!inDetail && owner ? location(owner) + ' · ' : ''}Cada {care.intervalValue} {care.intervalUnit}{minutes === undefined ? '' : ' · ' + Math.round(minutes) + ' min'}</p>
          <span className="text-sm text-text-main"><span aria-hidden="true" className={'mr-1.5 inline-block size-1.5 rounded-full ' + (paused ? 'bg-text-dim' : state === 'Fresco' ? 'bg-teal-600' : state === 'Próximo' ? 'bg-amber-500' : 'bg-violet-500')} />{paused ? 'En pausa' : state}{daysSinceLastExecution === undefined ? ' · Sin primera ejecución' : daysSinceLastExecution === 0 ? ' · Hoy' : ' · Hace ' + daysSinceLastExecution + 'd'}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={careAction} disabled={paused}
            aria-label={'Iniciar timer de ' + care.text} title="Iniciar timer"
            onClick={() => onPlay(care.id, context, care.text)}>
            <TrackerIcon className="size-4 text-[#b45f06] [.theme-kyoto-dusk_&]:text-amber-400" />
          </button>
          <button type="button" className={careAction} disabled={paused}
            aria-label={'Completar ' + care.text} title="Completar"
            onClick={() => { onCheck(care.id, context, care.text); setNow(Date.now()); }}>
            <CheckCircle2 aria-hidden="true" className="size-4 text-emerald-600 [.theme-kyoto-dusk_&]:text-emerald-400" />
          </button>
          <details className="relative">
            <summary aria-label={'Más acciones de ' + care.text} className={button + ' cursor-pointer list-none'}><Ellipsis size={18} /></summary>
            <div className="absolute right-0 z-10 flex w-40 flex-col bg-base p-2 shadow-lg">
              <button className={button} onClick={() => open({ action: 'editCare', area: care.category, place: owner, care })}>Editar cuidado</button>
              <button className={button} onClick={() => updateCare({ paused: !care.paused })}>{care.paused ? 'Reanudar' : 'Pausar'}</button>
              <button className={button} onClick={() => setRemoveCare(care.id)}>Eliminar cuidado</button>
            </div>
          </details>
        </div></div>
        {care.notes && <p className='mt-1 whitespace-pre-wrap break-words text-sm text-text-dim'>{care.notes}</p>}
        {checklist.length > 0 && <div className="mt-2 space-y-1">
          <p className="text-xs text-text-dim">{done} de {checklist.length} pasos</p>
          <progress aria-label={'Pasos de ' + care.text} max={checklist.length} value={done}
            className="block h-[3px] w-full appearance-none accent-emerald-600 [&::-webkit-progress-bar]:bg-border-line/60 [&::-webkit-progress-value]:bg-emerald-600 [&::-moz-progress-bar]:bg-emerald-600" />
        </div>}
        {removeCare === care.id && <div className="mt-3 border-t border-border-line pt-2 text-sm">
          {activeCareId === care.id ? <p>Guarda o descarta el timer de {care.text} antes de eliminarlo.</p>
            : <><p>¿Eliminar {care.text}? Sus registros seguirán en Historial.</p>
              <button className={primary} onClick={() => {
                if (saveInventory({ ...inventory, cares: inventory.cares.filter(item => item.id !== care.id) })) setRemoveCare(undefined);
              }}>Confirmar eliminación</button></>}
          <button className={button} onClick={() => setRemoveCare(undefined)}>Cancelar</button>
        </div>}
      </li>;
    })}</ul>;
  }

  function renderArea(key: string) {
    return <section key={key} className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2"><CategoryBadge config={config} area={key} /><button className={primary} onClick={() => open({ action: 'space', area: key })}><Plus size={14} />Nuevo espacio</button></div>
          <button className={button} onClick={() => open({ action: 'asset', area: key })}><Plus size={14} />Nuevo activo</button>
          {renderBranch(key)}
        </section>;
  }

  const assetForm = editor?.action === 'asset' || (editor?.action === 'edit' && editor.place && 'kind' in editor.place);
  const careForm = editor?.action === 'care' || editor?.action === 'editCare';
  const editedAsset = editor?.action === 'edit' && editor.place && 'kind' in editor.place ? editor.place : undefined;
  const nameField = editor && (
    <label className={fieldLabel}>
      <span className={caption}>{editor.action === 'note' ? 'Observación' : 'Nombre'}</span>
      <input className={field} name="name" required autoFocus
        defaultValue={editor.care?.text ?? (editor.action === 'edit' ? editor.place?.name : '')} />
    </label>
  );
  return <section className="w-full space-y-4 px-4 py-3 md:px-8">
    <div className="flex flex-wrap gap-2">
      <button className={navigationButton(!bySpace, 'bottom')} aria-pressed={!bySpace} onClick={() => { setBySpace(false); open(); }}><ListOrdered size={16} />Por Prioridad</button>
      <button className={navigationButton(bySpace, 'bottom')} aria-pressed={bySpace} onClick={() => setBySpace(true)}><Folder size={16} />Por Espacios</button>
    </div>
    {error && <p role="alert" className="rounded border border-primary/50 p-3 text-sm">{error}</p>}
    {editor && <form key={editor.action + (editor.place?.id || editor.area)} onSubmit={submit} className="space-y-4 border-y border-border-line py-4">
      <div><h2 className="text-lg font-medium">{editorTitles[editor.action]}</h2><p className="text-sm text-text-dim">{editor.place ? location(editor.place) : editor.area}</p></div>
      {editor.action === 'moveCare' ? <label className={fieldLabel}><span className={caption}>Destino</span><select className={field} name="parent" required defaultValue="">
        <option value="" disabled>Elegir ficha</option>
        {places.filter(place => place.category === editor.area && place.id !== editor.place?.id)
          .map(place => <option key={place.id} value={place.id}>{location(place)}</option>)}
      </select></label> : editor.action === 'move' ? <label className={fieldLabel}><span className={caption}>Ubicación</span><select className={field} name="parent" defaultValue={editor.place && 'kind' in editor.place ? editor.place.spaceId ?? '' : editor.place?.parentSpaceId ?? ''}>
        <option value="">Nivel del Área</option>
        {inventory.spaces.filter(space => space.category === editor.area && !path(space.id).includes(editor.place?.id ?? ''))
          .map(space => <option key={space.id} value={space.id}>{location(space)}</option>)}
      </select></label> : !careForm && nameField}
      {careForm && <>
      <section className={formSection} aria-label="Datos del cuidado">
        <h3 className="text-sm font-medium">Datos del cuidado</h3>
        {nameField}
        <div className="grid gap-3 sm:grid-cols-3">
          <label className={fieldLabel}><span className={caption}>Intervalo</span><input className={field} name="interval" type="number" min="1" defaultValue={editor.care?.intervalValue ?? 7} required /></label>
          <label className={fieldLabel}><span className={caption}>Unidad</span><select className={field} name="unit" defaultValue={editor.care?.intervalUnit}><option>días</option><option>semanas</option><option>meses</option></select></label>
          <label className={fieldLabel}><span className={caption}>Minutos estimados</span><input className={field} name="estimate" type="number" min="1" defaultValue={editor.care?.estimatedMinutes} /></label>
        </div>
      </section>
      <section className={formSection} aria-label="Última ejecución y notas">
        <h3 className="text-sm font-medium">Última ejecución y notas</h3>
        <label className={fieldLabel}><span className={caption}>Última vez que se hizo</span>
          <input className={field} name="lastExecutedAt" type="date" max={formatDateOnly(new Date(now))}
            defaultValue={Number.isFinite(parseCareDate(editor.care?.lastExecutedAt)) ? formatDateOnly(new Date(parseCareDate(editor.care?.lastExecutedAt))) : ''} />
        </label>
        <label className={fieldLabel}><span className={caption}>Notas de cuidado</span>
          <textarea className={field} name="notes" rows={2} defaultValue={editor.care?.notes} />
        </label>
      </section>
      <fieldset className={formSection}>
        <legend className="pr-2 text-sm font-medium">Pasos</legend>
        {steps.map((step, index) => <div key={step.id} className="flex flex-wrap items-center gap-1">
          <input className={field + ' flex-1'} aria-label={'Paso ' + (index + 1)} value={step.text} onChange={event =>
            setSteps(steps.map(item => item.id === step.id ? { ...item, text: event.target.value } : item))} />
          {[-1, 1].map(offset => <button key={offset} type="button" className={button}
            aria-label={(offset < 0 ? 'Subir paso ' : 'Bajar paso ') + (index + 1)}
            disabled={!steps[index + offset]} onClick={() => {
              const next = [...steps];
              [next[index], next[index + offset]] = [next[index + offset], next[index]];
              setSteps(next);
            }}>{offset < 0 ? '↑' : '↓'}</button>)}
          <button type="button" className={button} aria-label={'Quitar paso ' + (index + 1)} onClick={() => setSteps(steps.filter(item => item.id !== step.id))}><Trash2 size={16} /></button>
        </div>)}
        <button type="button" className={button} onClick={() => setSteps([...steps, { id: crypto.randomUUID(), text: '', done: false }])}><Plus size={16} />Añadir paso</button>
      </fieldset></>}
      {assetForm && <div className="grid gap-3 sm:grid-cols-2">
        <label className={fieldLabel}><span className={caption}>Tipo</span><select className={field} name="kind" defaultValue={editedAsset?.kind ?? 'equipo'}><option>equipo</option><option>superficie</option><option>sistema</option><option>objeto</option></select></label>
        <label className={fieldLabel}><span className={caption}>Estado</span><select className={field} name="status" defaultValue={editedAsset?.status ?? 'activo'}><option value="activo">Activo</option><option value="en_observacion">En observación</option><option value="pausado">Pausado</option><option value="retirado">Retirado</option></select></label>
        <label className={fieldLabel}><span className={caption}>Insumos</span><input className={field} name="supplies" defaultValue={editedAsset?.supplies} /></label>
      </div>}
      {(assetForm || editor.action === 'edit') && <label className={fieldLabel}><span className={caption}>Notas</span><textarea className={field} name="notes" defaultValue={editor.action === 'edit' ? editor.place?.notes : ''} /></label>}
      {editor.action === 'task' && <label className={fieldLabel}><span className={caption}>Destino</span><select className={field} name="project"><option value="">Hoy</option>
        {tasks.filter(task => task.type === 'Proyecto' && !task.completed).map(task => <option key={task.id} value={task.id}>{task.text}</option>)}
      </select></label>}
      <div className="flex gap-2 border-t border-border-line/70 pt-2"><button className={button + ' font-semibold text-text-main'}><Check aria-hidden="true" size={16} />Guardar</button><button className={button} type="button" onClick={() => open()}>Cancelar</button></div>
    </form>}
    {!bySpace ? <>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className={fieldLabel}>
          <span className={caption}>Área</span>
          <Select variant="underline" ariaLabel="Área" className={filterField}
            value={area} onChange={value => { setArea(value); setFilter(''); }}
            options={[{ value: '', label: 'Todas las áreas' }, ...categories.map(key => ({ value: key, label: key }))]} />
        </div>
        <div className={fieldLabel}>
          <span className={caption}>Espacio o activo</span>
          <Select variant="underline" ariaLabel="Espacio o activo" className={filterField}
            value={filter} onChange={setFilter} options={[
              { value: '', label: 'Todos los espacios y activos' },
              ...places.filter(item => !area || item.category === area).map(item => ({ value: item.id, label: location(item) })),
            ]} />
        </div>
        <div className={fieldLabel}>
          <span className={caption}>Duración</span>
          <Select variant="underline" ariaLabel="Duración" className={filterField}
            value={duration} onChange={setDuration} options={[
              { value: '', label: 'Cualquier duración' }, { value: 'short', label: '≤15 min' },
              { value: 'medium', label: 'Más de 15 a 30 min' }, { value: 'long', label: 'Más de 30 min' },
            ]} />
        </div>
      </div>{careRows(false)}
    </> : <div className="grid items-start gap-6 md:grid-cols-[minmax(15rem,1fr)_minmax(0,2fr)]">
      <nav aria-label="Árbol de espacios" className={(selected ? 'hidden md:block ' : '') + 'space-y-4 border-border-line md:border-r md:pr-5'}>
        {categories.filter(key => populated.has(key)).map(renderArea)}
        {emptyAreas.length > 0 && <details>
          <summary className="min-h-11 cursor-pointer py-3 text-sm">Áreas vacías ({emptyAreas.length})</summary>
          <div className="space-y-3">{emptyAreas.map(renderArea)}</div>
        </details>}
      </nav>
      {selected ? <article className="min-w-0 space-y-5">
        <button className={button + ' md:hidden'} onClick={() => select('')}><ArrowLeft size={16} />Volver al árbol</button>
        <header className="space-y-2 border-b border-border-line pb-4">
          <p className="text-sm text-text-dim">{location(selected)}</p>
          <h2 className="flex items-center gap-2 text-xl font-medium">{selectedAsset ? <Box className="text-accent" /> : <Folder className="text-accent" />}{selected.name}</h2>
          {selectedAsset && <p className="text-sm capitalize text-text-dim">{selectedAsset.kind} · {selectedAsset.status.replace('_', ' ')}</p>}
          {selected.notes && <p className="whitespace-pre-wrap text-sm">{selected.notes}</p>}
          {selectedAsset?.supplies && <p className="text-sm"><strong>Insumos</strong> {selectedAsset.supplies}</p>}
          <div className="flex flex-wrap gap-2">
            <button className={button} onClick={() => open({ action: 'edit', area: selected.category, place: selected })}><Pencil size={14} />Editar</button>
            <button className={button} onClick={() => open({ action: 'move', area: selected.category, place: selected })}><Folder size={14} />Mover</button>
            {selectedAsset && selectedAsset.status !== 'retirado' && <button className={button} onClick={() => saveInventory({ ...inventory, assets: inventory.assets.map(asset => asset.id === detail ? { ...asset, status: 'retirado', updatedAt: new Date().toISOString() } : asset) })}>Retirar</button>}
            <button className={button} onClick={() => { open(); setConfirmDelete(true); }}><Trash2 size={14} />Eliminar</button>
            {selectedSpace && <button className={button} onClick={() => saveInventory({ ...inventory, spaces: inventory.spaces.map(space => space.id === detail ? { ...space, paused: !space.paused, updatedAt: new Date().toISOString() } : space) })}>{selectedSpace.paused ? 'Reanudar espacio' : 'Pausar espacio'}</button>}
          </div>
          {confirmDelete && <div className="space-y-2 rounded border border-border-line bg-base-dim p-3">
            {blockers.length ? <><p>Antes de eliminar, revisa el contenido y los vínculos de esta ficha.</p><ul className="list-inside list-disc text-sm">{blockers.map((item, index) => <li key={index}>{item.id || item.open ? <button className="text-primary underline" onClick={item.open || (() => select(item.id))}>{item.name}</button> : item.name}</li>)}</ul></>
              : <button className={primary} onClick={() => {
                if (saveInventory({ ...inventory, spaces: inventory.spaces.filter(item => item.id !== detail), assets: inventory.assets.filter(item => item.id !== detail) })) select('');
              }}>Confirmar eliminación de {selected.name}</button>}
            <button className={button} onClick={() => setConfirmDelete(false)}>Cerrar</button>
          </div>}
        </header>
        <div className="flex flex-wrap gap-2">
          {selectedSpace && <><button className={button} onClick={() => open({ action: 'space', area: selected.category, place: selected })}><Plus size={14} />Añadir subespacio</button>
            <button className={button} onClick={() => open({ action: 'asset', area: selected.category, place: selected })}><Box size={14} />Añadir activo</button></>}
          <button className={primary} onClick={() => open({ action: 'care', area: selected.category, place: selected })}><Repeat size={14} />Añadir cuidado</button>
          <button className={button} onClick={() => open({ action: 'task', area: selected.category, place: selected })}><Plus size={14} />Crear tarea vinculada</button>
        </div>
        <section><h3 className="mb-2 flex items-center gap-2 font-medium"><Repeat size={16} className="text-accent" />Cuidados</h3>{careRows(true)}</section>
        <section className="space-y-2 border-t border-border-line pt-4">
          <h3 className="flex items-center gap-2 font-medium"><BookOpen size={16} className="text-accent" />Bitácora</h3>
          <div className="flex flex-wrap gap-2"><button className={button} onClick={() => open({ action: 'note', area: selected.category, place: selected })}><Plus size={14} />Añadir observación</button>
            {onHistory && <button className={button} onClick={() => onHistory(detail)}><Clock size={14} />Ver historial</button>}</div>
          <ul className="space-y-1 text-sm">{[...selected.logs, ...relatedHistory.filter(record => record.isCompletion).map(record => ({
            id: record.id, date: record.date, text: record.taskSnapshotText ?? '',
          }))].sort((a, b) => b.date.localeCompare(a.date)).map(entry => <li key={entry.id}>{new Date(entry.date).toLocaleDateString('es')} · {entry.text}</li>)}</ul>
        </section>
      </article> : <p className="hidden py-6 text-sm text-text-dim md:block">Abre una ficha para gestionar sus cuidados y consultar la bitácora.</p>}
    </div>}
  </section>;
}

function assetFields(data: FormData) {
  return {
    kind: data.get('kind') as Asset['kind'],
    status: data.get('status') as Asset['status'],
    notes: String(data.get('notes') ?? '').trim(),
    supplies: String(data.get('supplies') ?? '').trim(),
  };
}
