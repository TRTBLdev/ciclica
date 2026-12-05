import React, { useState, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { Play, Pause, Save, CheckCircle2, Circle, X, ChevronDown, Plus, Edit2, Search, ArrowLeft, Trash2, MoreVertical, Zap, Clock, HeartHandshake } from 'lucide-react';
import { Reorder } from 'motion/react';
import { AppTask, CareInventory, CareItem, ChecklistItem, Config, HistoryRecord, TaskType } from '../types';
import { cn } from '../lib/utils';
import CategoryBadge from './ui/CategoryBadge';
import AllocationBadge from './ui/AllocationBadge';
import UniversalItemForm from './UniversalItemForm';
import { getTypeIcon } from './TaskItem';
import { canTrackTask } from '../domain/appearance';
import LinkedText from './ui/LinkedText';
import OmnibarCareEditor from './OmnibarCareEditor';
import { isCarePaused } from '../domain/care';
import { getOmnibarCares, getOmnibarSearchResults, getQuickTrackItems, getRecentTrackedTasks, getTrackableDescendants } from '../domain/omnibarSearch';
import { isTaskEffectivelyPaused } from '../domain/pause';

interface OmnibarProps {
  activeTimer: {
    taskId: string;
    startTime: string;
    sessionStart?: string;
    elapsedSeconds: number;
    careText?: string;
    careContext?: import('../types').PlaceSnapshot;
    isRunning: boolean;
  } | null;
  tasks: AppTask[];
  careInventory?: CareInventory;
  onStartCare?: (id: string) => void;
  onOpenCare?: (id: string) => void;
  onUpdateCare?: (id: string, patch: Partial<Pick<CareItem, 'notes' | 'checklist' | 'quickTrack'>>) => void;
  history: HistoryRecord[];
  config: Config | null;
  onPause: () => void;
  onResume: () => void;
  onStop: (saveHistory: boolean) => void;
  onDiscard: () => void;
  onStartTimer: (taskId: string) => void;
  onToggleTask: (task: AppTask) => void;
  onUpdateStartTime: (newStartTime: string) => void;
  onAddTask: (task: Omit<AppTask, 'id'>) => void;
  onUpdateTask: (id: string, updates: Partial<AppTask>) => void;
  onDeleteTask: (id: string) => void;
  onPauseTask?: (id: string) => void;
  onResumeTask?: (id: string) => void;
  isMinimized?: boolean;
  onToggleMinimize?: () => void;
  onNavigate?: (view: string, taskId?: string) => void;
  onOpenCapture?: () => void;
  isMobilePanel?: boolean;
}

type OmnibarMode = 'search' | 'editTime' | 'editTask' | 'createTask';

type FamilyContext = {
  parentId: string;
  childType: TaskType;
};

const GripIcon = () => (
  <svg className="w-3.5 h-3.5 text-text-dim/40 shrink-0 cursor-grab active:cursor-grabbing" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="9" cy="5" r="1" />
    <circle cx="9" cy="12" r="1" />
    <circle cx="9" cy="19" r="1" />
    <circle cx="15" cy="5" r="1" />
    <circle cx="15" cy="12" r="1" />
    <circle cx="15" cy="19" r="1" />
  </svg>
);

export default function Omnibar({
  activeTimer,
  tasks,
  careInventory, onStartCare, onOpenCare, onUpdateCare,
  history,
  config,
  onPause,
  onResume,
  onStop,
  onDiscard,
  onStartTimer,
  onToggleTask,
  onUpdateStartTime,
  onAddTask,
  onUpdateTask,
  onDeleteTask,
  onPauseTask,
  onResumeTask,
  isMinimized = false,
  onToggleMinimize,
  onNavigate,
  onOpenCapture,
  isMobilePanel = false
}: OmnibarProps) {
  const [ticker, setTicker] = useState(0);
  const [mode, setMode] = useState<OmnibarMode>('search');
  const mobilePanelRef = useRef<HTMLDivElement>(null);
  const isMobileCreate = isMobilePanel && mode === 'createTask';
  const isCareTimer = Boolean(activeTimer?.careContext || activeTimer?.careText);
  const fitVisualViewport = isMobileCreate || (isMobilePanel && isCareTimer);

  useLayoutEffect(() => {
    const panel = mobilePanelRef.current;
    const viewport = window.visualViewport;
    if (!fitVisualViewport || !panel || !viewport) return;

    const updatePanelBounds = () => {
      const layoutHeight = document.documentElement.clientHeight || window.innerHeight;
      const visibleBottom = viewport.offsetTop + viewport.height;
      // The bottom tabs and the obscured part of the layout viewport can overlap.
      const navHeight = document.querySelector('[data-mobile-nav]')?.getBoundingClientRect().height || 50;
      const bottom = Math.max(navHeight, layoutHeight - visibleBottom);
      const spaceAboveBottom = layoutHeight - bottom - viewport.offsetTop;
      const maxHeight = Math.max(0, Math.min(viewport.height * 0.85, spaceAboveBottom));
      panel.style.bottom = `${bottom}px`;
      panel.style.maxHeight = `${maxHeight}px`;
    };

    updatePanelBounds();
    viewport.addEventListener('resize', updatePanelBounds);
    viewport.addEventListener('scroll', updatePanelBounds);
    window.addEventListener('resize', updatePanelBounds);
    return () => {
      viewport.removeEventListener('resize', updatePanelBounds);
      viewport.removeEventListener('scroll', updatePanelBounds);
      window.removeEventListener('resize', updatePanelBounds);
      panel.style.removeProperty('bottom');
      panel.style.removeProperty('max-height');
    };
  }, [fitVisualViewport]);
  
  // Search state
  const [search, setSearch] = useState('');
  const [expandedSearchContainerId, setExpandedSearchContainerId] = useState<string | null>(null);
  
  const [editingTask, setEditingTask] = useState<AppTask | null>(null);
  const [editForm, setEditForm] = useState<{
    text: string;
    category?: string;
    subCategory?: string;
    duracion?: number;
    priority?: string;
  }>({ text: '' });
  
  // Edit Time state
  const [editHHMM, setEditHHMM] = useState('');
  const [editMinutes, setEditMinutes] = useState(0);

  // Active item inline editing states inside timer
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [editTitleText, setEditTitleText] = useState('');
  const [isEditingNotes, setIsEditingNotes] = useState(false);
  const [editNotesText, setEditNotesText] = useState('');
  const [editingChecklistItemId, setEditingChecklistItemId] = useState<string | null>(null);
  const [editingChecklistItemText, setEditingChecklistItemText] = useState('');
  const [newChecklistItemText, setNewChecklistItemText] = useState('');
  const [familyContext, setFamilyContext] = useState<FamilyContext | null>(null);

  useEffect(() => {
    setIsEditingTitle(false);
    setIsEditingNotes(false);
    setEditingChecklistItemId(null);
    setNewChecklistItemText('');
  }, [activeTimer?.taskId]);

  useEffect(() => {
    if (!activeTimer || !activeTimer.isRunning) return;
    const interval = setInterval(() => {
      setTicker(prev => prev + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [activeTimer]);

  useEffect(() => {
    if (!activeTimer) return;

    const activeTask = tasks.find(task => task.id === activeTimer.taskId);
    const parent = activeTask?.parentId
      ? tasks.find(task => task.id === activeTask.parentId)
      : undefined;

    setFamilyContext(parent && activeTask
      ? { parentId: parent.id, childType: activeTask.type }
      : null);
  }, [activeTimer?.taskId, tasks]);

  useEffect(() => {
    if (mode !== 'createTask' && mode !== 'editTask') return;
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (event.defaultPrevented) return;
      if (document.querySelector('[data-ciclica-select-open="true"]')) return;
      event.preventDefault();
      setMode('search');
      setEditingTask(null);
    };
    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [mode]);

  const matchingCares = useMemo(() => careInventory ? getOmnibarCares(careInventory, search) : [], [careInventory, search]);

  function renderCareResult(care: CareItem) {
    const paused = Boolean(careInventory && isCarePaused(care, careInventory));
    const owner = care.assetId ? careInventory?.assets.find(asset => asset.id === care.assetId)
      : careInventory?.spaces.find(space => space.id === care.spaceId);
    return <div key={care.id} className="flex items-center gap-2 px-2 py-1 text-left">
      <HeartHandshake size={15} className="shrink-0 text-accent" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <button type="button" className="block max-w-full truncate text-left text-xs font-medium text-text-main"
          onClick={() => onOpenCare?.(care.id)}>{care.text}</button>
        <span className="block truncate text-[10px] text-text-dim">{[owner?.name ?? care.category, paused && 'En pausa'].filter(Boolean).join(' · ')}</span>
      </div>
      {onUpdateCare && <button type="button" className="grid size-9 shrink-0 place-items-center rounded-full hover:bg-base-dim"
        aria-label={(care.quickTrack ? 'Quitar de acceso rápido ' : 'Fijar en acceso rápido ') + care.text}
        aria-pressed={Boolean(care.quickTrack)} onClick={() => onUpdateCare(care.id, { quickTrack: !care.quickTrack })}>
        <Zap size={14} className={care.quickTrack ? 'fill-current text-amber-500' : 'text-text-dim'} />
      </button>}
      {onStartCare && <button type="button" disabled={paused || Boolean(activeTimer)}
        className="grid size-9 shrink-0 place-items-center rounded-full text-text-dim hover:bg-base-dim disabled:opacity-40"
        aria-label={'Iniciar timer de ' + care.text} onClick={() => { onStartCare(care.id); setSearch(''); }}><Play size={15} /></button>}
    </div>;
  }

  const filteredTasks = useMemo(() => {
    return getOmnibarSearchResults(tasks, history, search);
  }, [history, tasks, search]);

  const expandedSearchDescendants = useMemo(
    () => expandedSearchContainerId
      ? getTrackableDescendants(expandedSearchContainerId, tasks, history)
      : [],
    [expandedSearchContainerId, tasks, history],
  );

  const quickTrackItems = useMemo(
    () => getQuickTrackItems(tasks, history),
    [tasks, history],
  );

  const recentTrackedItems = useMemo(
    () => getRecentTrackedTasks(tasks, history, new Set(quickTrackItems.map(item => item.id)), 3),
    [tasks, history, quickTrackItems],
  );

  const contextParent = familyContext
    ? tasks.find(task => task.id === familyContext.parentId)
    : undefined;
  const contextChildren = contextParent && familyContext
      ? tasks.filter(task => {
        return task.parentId === contextParent.id
          && task.type === familyContext.childType
          && task.type !== 'Pulso'
          && task.type !== 'Rutina'
          && (task.id === activeTimer?.taskId || canTrackTask(task, tasks, history));
      })
    : [];

  const familyContextUI = contextParent && contextChildren.length > 0 ? (
    <section className="flex flex-col gap-2 py-2 text-left">
      <div className="flex items-center gap-2 min-w-0">
        <span className="text-[9px] uppercase tracking-widest font-mono text-text-dim shrink-0">En</span>
        {getTypeIcon(contextParent.type, "w-3 h-3 stroke-[2] fill-none text-text-dim shrink-0")}
        <span className="truncate text-[11px] text-text-main font-medium">{contextParent.text}</span>
      </div>
      <p className="text-[10px] text-text-dim leading-relaxed">
        {activeTimer ? 'Finaliza o descarta el tracker actual antes de iniciar otro elemento.' : 'Elige otro elemento o usa la búsqueda para continuar.'}
      </p>
      <div className="flex flex-col divide-y divide-border-line/50">
        {contextChildren.map(child => {
          const isActiveChild = child.id === activeTimer?.taskId;
          const canTrackChild = canTrackTask(child, tasks, history);

          return (
            <div key={child.id} className={cn("flex items-center gap-2 py-2", isActiveChild && "text-accent")}>
              <div className="min-w-0 flex-1 flex items-center gap-2">
                <span className={cn("w-1.5 h-1.5 rounded-full shrink-0", isActiveChild ? "bg-accent animate-pulse" : "bg-border-line")} />
                <span className="truncate text-[11px] text-text-main">{child.text}</span>
                {isActiveChild && <span className="text-[8px] font-mono uppercase tracking-wide text-accent shrink-0">en seguimiento</span>}
              </div>
              {!isActiveChild && canTrackChild && (
                <button
                  onClick={() => onToggleTask(child)}
                  className="p-1 bg-transparent border-0 cursor-pointer text-text-dim hover:text-accent transition-colors"
                  title="Completar"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                </button>
              )}
              {canTrackChild && !isActiveChild && (
                <button
                  disabled={Boolean(activeTimer)}
                  onClick={() => onStartTimer(child.id)}
                  className={cn(
                    "p-1 bg-transparent border-0 transition-colors",
                    activeTimer ? "text-text-dim/35 cursor-not-allowed" : "text-text-dim cursor-pointer hover:text-accent"
                  )}
                  title={activeTimer ? 'Finaliza o descarta el tracker actual antes de iniciar otro' : 'Iniciar tracker'}
                >
                  <Play className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          );
        })}
      </div>
    </section>
  ) : null;

  const handleItemClick = (t: AppTask) => {
    if (!onNavigate) return;
    if (isTaskEffectivelyPaused(t, tasks)) {
      onNavigate('pausados', t.id);
      return;
    }
    const parentRoutine = t.parentId
      ? tasks.find(candidate => candidate.id === t.parentId && candidate.type === 'Rutina')
      : undefined;
    if (parentRoutine) {
      onNavigate('rutinas', parentRoutine.id);
      return;
    }
    if (t.type === 'Proyecto') {
      onNavigate('proyectos', t.id);
    } else if (t.type === 'Rutina' || t.type === 'Hábito') {
      const routineId = t.type === 'Hábito' && t.parentId && tasks.some(candidate => candidate.id === t.parentId && candidate.type === 'Rutina')
        ? t.parentId
        : t.id;
      onNavigate('rutinas', routineId);
    } else if (t.type === 'Tarea' || t.type === 'Pulso') {
      onNavigate('proyectos', t.id);
    }
  };

  const handleEditClick = (t: AppTask) => {
    setEditingTask(t);
    setMode('editTask');
  };

  const handleDeleteClick = (id: string) => {
    if (confirm('¿Estás seguro de eliminar este ítem?')) {
      onDeleteTask(id);
    }
  };

  const startEditTimeMode = () => {
    if (!activeTimer) return;
    const sessionStartISO = activeTimer.sessionStart || activeTimer.startTime;
    const startDate = new Date(sessionStartISO);
    const hh = String(startDate.getHours()).padStart(2, '0');
    const mm = String(startDate.getMinutes()).padStart(2, '0');
    setEditHHMM(`${hh}:${mm}`);
    
    let curSecs = activeTimer.elapsedSeconds;
    if (activeTimer.isRunning) {
      const elapsedMs = new Date().getTime() - new Date(activeTimer.startTime).getTime();
      curSecs += Math.floor(elapsedMs / 1000);
    }
    setEditMinutes(Math.floor(curSecs / 60));
    setMode('editTime');
  };

  const saveTimeEdit = () => {
    const [h, m] = editHHMM.split(':').map(Number);
    if (!isNaN(h) && !isNaN(m) && activeTimer) {
      const sessionStartISO = activeTimer.sessionStart || activeTimer.startTime;
      const d = new Date(sessionStartISO);
      d.setHours(h);
      d.setMinutes(m);
      d.setSeconds(0);
      d.setMilliseconds(0);
      onUpdateStartTime(d.toISOString());
    }
    setMode('search');
  };

  // RENDER OMNIBAR (EXPANDED)
  
  let activeTimerUI = null;
  if (activeTimer) {
    const task = isCareTimer ? undefined : tasks.find(t => t.id === activeTimer.taskId);
    const care = isCareTimer ? careInventory?.cares.find(item => item.id === activeTimer.taskId) : undefined;
    const taskName = care?.text || task?.text || activeTimer.careText || 'TAREA SIN NOMBRE';
    let totalSeconds = activeTimer.elapsedSeconds;
    if (activeTimer.isRunning) {
      const elapsedMs = new Date().getTime() - new Date(activeTimer.startTime).getTime();
      totalSeconds += Math.floor(elapsedMs / 1000);
    }
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const secs = totalSeconds % 60;
    const formattedTime = [
      hours > 0 ? String(hours).padStart(2, '0') : null,
      String(minutes).padStart(2, '0'),
      String(secs).padStart(2, '0')
    ].filter(Boolean).join(':');
    const decimalHours = parseFloat((totalSeconds / 3600).toFixed(2));

    // Handle Title Save
    const handleSaveTitleText = () => {
      if (task && editTitleText.trim() && editTitleText !== task.text) {
        onUpdateTask(task.id, { text: editTitleText.trim() });
      }
      setIsEditingTitle(false);
    };

    // Handle Notes Save
    const handleSaveNotesText = () => {
      if (task && editNotesText !== (task.notes || '')) {
        onUpdateTask(task.id, { notes: editNotesText });
      }
      setIsEditingNotes(false);
    };

    // Checklist toggles and updates
    const handleToggleCheckItem = (itemId: string) => {
      if (!task) return;
      const updatedChecklist = (task.checklist || []).map(item => 
        item.id === itemId ? { ...item, done: !item.done } : item
      );
      onUpdateTask(task.id, { checklist: updatedChecklist });
    };

    const handleSaveCheckItemText = (itemId: string, newText: string) => {
      if (!task) return;
      const updatedChecklist = (task.checklist || []).map(item => 
        item.id === itemId ? { ...item, text: newText.trim() } : item
      );
      onUpdateTask(task.id, { checklist: updatedChecklist });
      setEditingChecklistItemId(null);
    };

    const handleDeleteCheckItem = (itemId: string) => {
      if (!task) return;
      const updatedChecklist = (task.checklist || []).filter(item => item.id !== itemId);
      onUpdateTask(task.id, { checklist: updatedChecklist });
    };

    const handleAddCheckItem = () => {
      if (!task || !newChecklistItemText.trim()) return;
      const newItem = {
        id: `chk_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
        text: newChecklistItemText.trim(),
        done: false
      };
      const updatedChecklist = [...(task.checklist || []), newItem];
      onUpdateTask(task.id, { checklist: updatedChecklist });
      setNewChecklistItemText('');
    };

    const handleReorderChecklist = (checklist: ChecklistItem[]) => {
      if (!task) return;
      onUpdateTask(task.id, { checklist });
    };

    // Check what metadata badges to show based on task type
    const hasPriority = task && (task.type === 'Tarea' || task.type === 'Hábito' || task.type === 'Proyecto');
    const hasAllocation = task && (task.type === 'Tarea' || task.type === 'Proyecto');
    const hasNotes = task && (task.type === 'Tarea' || task.type === 'Hábito');
    const hasChecklist = task && (task.type === 'Tarea' || task.type === 'Hábito');

    activeTimerUI = (
      <div className="flex flex-col gap-3 pb-4 mb-4 border-b border-border-line/60 shrink-0">
        <div className="flex justify-between items-center w-full">
          <div className="flex items-center gap-2">
            <Circle className={cn("w-2 h-2 fill-current", activeTimer.isRunning ? "text-accent animate-pulse" : "text-secondary")} />
            <span className="text-[10px] font-mono uppercase text-text-dim tracking-widest">
              {activeTimer.isRunning ? 'EN TIEMPO REAL' : 'PAUSADO'}
            </span>
          </div>
          <div className="flex gap-2 items-center">
            {/* Click on minimal X to discard time */}
            <button onClick={onDiscard} className="p-1 cursor-pointer bg-transparent border-0 outline-none transition-colors" title="Descartar tiempo">
              <X className="w-4 h-4 text-text-dim hover:text-red-500" />
            </button>
          </div>
        </div>

        {/* Title and Metadata */}
        <div className="flex flex-col gap-1.5 text-left">
          {isEditingTitle ? (
            <input
              autoFocus
              type="text"
              className="w-full bg-base border border-border-line rounded-md px-2 py-0.5 text-xs text-text-main font-normal tracking-wide focus:outline-none focus:border-[#a2b29f]"
              value={editTitleText}
              onChange={e => setEditTitleText(e.target.value)}
              onBlur={handleSaveTitleText}
              onKeyDown={e => {
                if (e.key === 'Enter') handleSaveTitleText();
                if (e.key === 'Escape') setIsEditingTitle(false);
              }}
            />
          ) : (
            <span
              onClick={() => {
                setEditTitleText(taskName);
                setIsEditingTitle(true);
              }}
              className="font-normal text-xs tracking-wide text-text-main cursor-text hover:underline decoration-dotted block truncate"
              title="Haz clic para editar el título"
            >
              {taskName}
            </span>
          )}

          {/* Badges / Metadata row */}
          {task && (
            <div className="flex flex-wrap gap-1.5 mt-0.5 items-center">
              <span className="text-[9px] uppercase tracking-wider px-2 py-0.5 rounded bg-base-dim/40 text-text-dim font-mono font-medium flex items-center gap-1.5">
                {getTypeIcon(task.type, "w-3 h-3 stroke-[2] fill-none")}
                <span>{task.type === 'Rutina' ? 'Rutina' : task.type === 'Proyecto' ? 'Proyecto' : task.type === 'Hábito' ? 'Hábito' : 'Tarea'}</span>
              </span>
              <CategoryBadge area={task.category} subCategory={task.subCategory} config={config} />
              {hasAllocation && task.allocationType && <AllocationBadge allocation={task.allocationType} />}
            </div>
          )}
        </div>

        {/* Time Tracking Row (Clicking elapsed time opens adjust panel) */}
        {mode === 'editTime' ? (
          <div className="flex gap-3 items-center w-full p-3 bg-base-dim/10 rounded-xl border border-border-line/40 animate-in slide-in-from-top-2">
            <div className="flex flex-col gap-1 flex-1 text-left">
              <label className="text-[9px] uppercase tracking-wider text-text-dim font-mono">Hora Inicio</label>
              <input type="time" className="px-2.5 py-1 text-xs bg-base border border-border-line rounded-lg text-text-main font-mono outline-none w-full" value={editHHMM} onChange={e => setEditHHMM(e.target.value)} />
            </div>
            <div className="flex flex-col gap-1 flex-1 text-left">
              <label className="text-[9px] uppercase tracking-wider text-text-dim font-mono">Duración (mins)</label>
              <input type="number" min={0} className="px-2.5 py-1 text-xs bg-base border border-border-line rounded-lg text-text-main font-mono outline-none w-full" value={editMinutes} onChange={e => setEditMinutes(Number(e.target.value))} />
            </div>
            <button onClick={saveTimeEdit} className="p-2 text-text-dim hover:text-accent bg-transparent cursor-pointer outline-none border-none mt-4 transition-colors flex items-center justify-center" title="Guardar">
              <CheckCircle2 className="w-4.5 h-4.5" />
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2 w-full py-1">
            <div 
              onClick={startEditTimeMode}
              className="flex items-end gap-1 cursor-pointer hover:opacity-80 transition-opacity"
              title="Click para ajustar la hora de inicio y duración"
            >
              <div className="text-2xl text-text-main tracking-tight leading-none font-mono font-semibold">
                {formattedTime}
              </div>
              <div className="text-primary text-[10px] pb-0.5 font-mono ml-1">
                ({decimalHours}h)
              </div>
            </div>
            
            <div className="flex items-center gap-2 shrink-0">
              {activeTimer.isRunning ? (
                <button onClick={onPause} className="p-1.5 cursor-pointer bg-transparent outline-none transition-colors border-0 hover:bg-base-dim/40 rounded-full" title="Pausar">
                  <Pause className="w-4 h-4 text-text-dim hover:text-accent" /> 
                </button>
              ) : (
                <button onClick={onResume} className="p-1.5 cursor-pointer bg-transparent outline-none transition-colors border-0 hover:bg-base-dim/40 rounded-full" title="Reanudar">
                  <Play className="w-4 h-4 text-text-dim hover:text-accent" /> 
                </button>
              )}
              <button onClick={() => onStop(false)} className="p-1.5 cursor-pointer bg-transparent outline-none transition-colors border-0 hover:bg-base-dim/40 rounded-full" title={isCareTimer ? "Guardar sesión sin completar cuidado" : "Guardar sesión sin completar tarea"}>
                <Save className="w-4 h-4 text-text-dim hover:text-text-main" /> 
              </button>
              <button onClick={() => onStop(true)} className="p-1.5 cursor-pointer bg-transparent outline-none transition-colors border-0 hover:bg-base-dim/40 rounded-full" title={isCareTimer ? "Completar y finalizar cuidado" : "Completar y finalizar tarea"}>
                <CheckCircle2 className="w-4 h-4 text-text-dim hover:text-accent" /> 
              </button>
            </div>
          </div>
        )}

        <div className={cn("flex flex-col gap-3 pr-1", !isCareTimer && "max-h-[42vh] overflow-y-auto no-scrollbar")}>
        {care && onUpdateCare && <OmnibarCareEditor key={care.id} care={care} onUpdate={onUpdateCare} />}
        {/* Notes (Task/Habit specific) */}
        {hasNotes && task && (
          <div className="text-left flex flex-col gap-1 mt-1">
            <span className="text-[9px] text-text-dim font-mono uppercase tracking-widest font-bold">Notas</span>
            {isEditingNotes ? (
              <textarea
                autoFocus
                className="w-full bg-transparent border-b border-border-line text-xs text-text-main focus:outline-none focus:border-[#a2b29f] py-1 min-h-[60px] resize-none font-sans font-light"
                value={editNotesText}
                onChange={e => setEditNotesText(e.target.value)}
                onBlur={handleSaveNotesText}
                onKeyDown={e => {
                  if (e.key === 'Escape') setIsEditingNotes(false);
                }}
              />
            ) : (
              <p
                onClick={() => {
                  setEditNotesText(task.notes || '');
                  setIsEditingNotes(true);
                }}
                className={cn(
                  "text-xs text-text-main/80 cursor-text hover:text-text-main transition-colors font-light leading-relaxed min-h-[24px] py-1 border-b border-transparent hover:border-border-line/20",
                  !task.notes && "italic text-text-dim/80"
                )}
                title="Haz clic para añadir o editar notas"
              >
                {task.notes ? <LinkedText text={task.notes} /> : 'Añadir notas o anotaciones rápidas para esta tarea...'}
              </p>
            )}
          </div>
        )}

        {/* Checklist (Task/Habit specific) */}
        {hasChecklist && task && (
          <div className="text-left flex flex-col gap-1.5 mt-1 border-t border-border-line/40 pt-2.5">
            <span className="text-[9px] text-text-dim font-mono uppercase tracking-widest font-bold">Checklist</span>
            
            <div className="flex flex-col gap-1.5">
              {(task.checklist || []).length === 0 ? (
                <span className="text-[10px] text-text-dim italic pl-1 font-light">Sin elementos en el checklist</span>
              ) : (
                <Reorder.Group axis="y" values={task.checklist || []} onReorder={handleReorderChecklist} className="flex flex-col gap-1.5">
                {(task.checklist || []).map(item => {
                  const isItemEditing = editingChecklistItemId === item.id;
                  return (
                    <Reorder.Item key={item.id} value={item} className="flex items-center justify-between gap-2.5 py-0.5 group/chk cursor-grab active:cursor-grabbing">
                      <div className="flex items-center gap-2 flex-1 min-w-0">
                        <GripIcon />
                        <button
                          type="button"
                          onClick={() => handleToggleCheckItem(item.id)}
                          className="focus:outline-none bg-transparent border-0 p-0 text-text-dim hover:text-accent cursor-pointer flex items-center justify-center shrink-0"
                        >
                          {item.done ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-500 stroke-[2.25]" />
                          ) : (
                            <Circle className="w-4 h-4 text-text-dim/60 stroke-[2.25]" />
                          )}
                        </button>
                        <div className="flex-1 min-w-0">
                          {isItemEditing ? (
                            <input
                              autoFocus
                              type="text"
                              className="w-full bg-base border border-border-line rounded px-1.5 py-0.5 text-xs text-text-main focus:outline-none focus:border-[#a2b29f]"
                              value={editingChecklistItemText}
                              onChange={e => setEditingChecklistItemText(e.target.value)}
                              onBlur={() => handleSaveCheckItemText(item.id, editingChecklistItemText)}
                              onKeyDown={e => {
                                if (e.key === 'Enter') handleSaveCheckItemText(item.id, editingChecklistItemText);
                                if (e.key === 'Escape') setEditingChecklistItemId(null);
                              }}
                            />
                          ) : (
                            <span
                              onClick={() => {
                                setEditingChecklistItemId(item.id);
                                setEditingChecklistItemText(item.text);
                              }}
                              className={cn(
                                "text-xs text-text-main cursor-text block truncate font-light",
                                item.done && "line-through opacity-50"
                              )}
                              title="Haz clic para editar"
                            >
                              <LinkedText text={item.text} />
                            </span>
                          )}
                        </div>
                      </div>
                      
                      <button
                        type="button"
                        onClick={() => handleDeleteCheckItem(item.id)}
                        className="text-text-dim hover:text-red-500 bg-transparent border-0 cursor-pointer text-xs shrink-0 opacity-0 group-hover/chk:opacity-100 transition-opacity"
                        title="Eliminar elemento"
                      >
                        ✕
                      </button>
                    </Reorder.Item>
                  );
                })}
                </Reorder.Group>
              )}
            </div>

            {/* Add checklist item */}
            <div className="flex gap-2 mt-1 w-full items-center">
              <input
                type="text"
                placeholder="Añadir elemento..."
                className="flex-1 py-1 text-xs bg-transparent text-text-main border-b border-border-line/30 focus:outline-none focus:border-[#a2b29f] placeholder:text-text-dim/60 font-light"
                value={newChecklistItemText}
                onChange={e => setNewChecklistItemText(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddCheckItem();
                  }
                }}
              />
              <button
                type="button"
                onClick={handleAddCheckItem}
                disabled={!newChecklistItemText.trim()}
                className={cn(
                  "p-1 hover:bg-base-dim rounded transition-colors cursor-pointer border-0 bg-transparent text-text-dim hover:text-text-main",
                  !newChecklistItemText.trim() && "opacity-30 pointer-events-none"
                )}
                title="Añadir elemento"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
        {familyContextUI}
        </div>
      </div>
    );
  }

  const content = (
    <div className={cn(
      "w-full bg-base flex flex-col relative",
      isMobileCreate
        ? "min-h-0 max-h-[inherit] overflow-y-auto overscroll-y-contain px-6 py-3"
        : isCareTimer
          ? "min-h-0 max-h-[inherit] overflow-y-auto overscroll-y-contain p-6 md:p-8"
          : "h-full overflow-hidden p-6 md:p-8",
    )}>

      {activeTimerUI}

      {!activeTimer && familyContextUI && (
        <div className="max-h-[42vh] overflow-y-auto no-scrollbar pr-1 pb-4 mb-4 border-b border-border-line/60">
          {familyContextUI}
        </div>
      )}

      {/* Mode Renderers */}
      {mode === 'search' && (
        <div className="flex flex-col gap-2 animate-in fade-in">
          {search.trim().length === 0 && (
            <div className="flex flex-col gap-3 max-h-[38vh] overflow-y-auto pr-1 no-scrollbar mb-2">
              {(quickTrackItems.length > 0 || matchingCares.length > 0) && (
                <section aria-label="Acceso rápido">
                  <h4 className="px-2.5 pb-1 flex items-center gap-1.5 text-[9px] font-mono uppercase tracking-widest text-text-dim">
                    <Zap className="w-3 h-3 text-amber-500 shrink-0" aria-hidden="true" />
                    <span>Acceso rápido</span>
                  </h4>
                  <ul className="m-0 list-none p-0 flex flex-col gap-1">
                    {!search.trim() && matchingCares.map(renderCareResult)}
                    {quickTrackItems.map(item => {
                      const isProject = item.type === 'Proyecto';
                      const isExpanded = expandedSearchContainerId === item.id;
                      const projectDescendants = isProject && isExpanded
                        ? getTrackableDescendants(item.id, tasks, history)
                        : [];

                      return (
                        <li key={item.id} className="rounded-lg hover:bg-base-dim/25 transition-colors">
                          <div className="flex items-center justify-between gap-2 px-2.5 py-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                if (isProject) {
                                  setExpandedSearchContainerId(isExpanded ? null : item.id);
                                } else if (!activeTimer) {
                                  onStartTimer(item.id);
                                }
                              }}
                              className="min-w-0 flex-1 flex items-center gap-2 border-0 bg-transparent p-0 text-left text-xs text-text-main cursor-pointer"
                              title={isProject ? 'Desplegar tareas para trackear' : activeTimer ? 'Finaliza o descarta el tracker actual antes de iniciar otro' : 'Iniciar tracker'}
                            >
                              {getTypeIcon(item.type, 'w-3.5 h-3.5 stroke-[2] fill-none shrink-0')}
                              <span className="truncate font-medium">{item.text}</span>
                              {item.category && <CategoryBadge area={item.category} subCategory={item.subCategory} config={config} />}
                            </button>
                            <div className="shrink-0 flex items-center gap-1">
                              {isProject ? (
                                <button
                                  type="button"
                                  onClick={() => setExpandedSearchContainerId(isExpanded ? null : item.id)}
                                  className="w-6 h-6 flex items-center justify-center border-0 bg-transparent text-text-dim hover:text-text-main cursor-pointer"
                                  title={isExpanded ? 'Ocultar tareas' : 'Elegir tarea'}
                                  aria-expanded={isExpanded}
                                >
                                  <ChevronDown className={cn('w-3.5 h-3.5 transition-transform', isExpanded && 'rotate-180')} />
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled={Boolean(activeTimer)}
                                  onClick={() => onStartTimer(item.id)}
                                  className={cn(
                                    'w-6 h-6 flex items-center justify-center border-0 bg-transparent transition-colors',
                                    activeTimer ? 'cursor-not-allowed opacity-35' : 'cursor-pointer text-text-dim hover:text-accent',
                                  )}
                                  title={activeTimer ? 'Finaliza o descarta el tracker actual antes de iniciar otro' : 'Iniciar tracker'}
                                  aria-label={`Iniciar tracker en ${item.text}`}
                                >
                                  <Play className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => onUpdateTask(item.id, { quickTrack: false })}
                                className="w-5 h-5 flex items-center justify-center border-0 bg-transparent text-text-dim/60 hover:text-text-main cursor-pointer"
                                title="Quitar de acceso rápido"
                                aria-label={`Quitar ${item.text} de acceso rápido`}
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          </div>

                          {isProject && isExpanded && (
                            <ul className="m-0 list-none border-t border-border-line/30 pl-8 pr-2.5 pb-1.5">
                              {projectDescendants.map(desc => (
                                <li key={desc.id} className="flex items-center justify-between gap-2 py-1.5 border-b border-border-line/20 last:border-0">
                                  <span className="min-w-0 truncate text-[11px] text-text-main">{desc.text}</span>
                                  <div className="shrink-0 flex items-center gap-1">
                                    <button
                                      type="button"
                                      disabled={Boolean(activeTimer)}
                                      onClick={() => {
                                        onStartTimer(desc.id);
                                        setExpandedSearchContainerId(null);
                                      }}
                                      className={cn(
                                        'w-6 h-6 flex items-center justify-center border-0 bg-transparent transition-colors',
                                        activeTimer ? 'cursor-not-allowed opacity-35' : 'cursor-pointer text-text-dim hover:text-accent',
                                      )}
                                      title={activeTimer ? 'Finaliza o descarta el tracker actual' : 'Iniciar tracker'}
                                    >
                                      <Play className="w-3.5 h-3.5" />
                                    </button>
                                    <span className="w-5 h-5 shrink-0" aria-hidden="true" />
                                  </div>
                                </li>
                              ))}
                            </ul>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              )}

              {recentTrackedItems.length > 0 && (
                <section aria-label="Recientes">
                  <h4 className="px-2.5 pb-1 flex items-center gap-1.5 text-[9px] font-mono uppercase tracking-widest text-text-dim">
                    <Clock className="w-3 h-3 text-text-dim shrink-0" aria-hidden="true" />
                    <span>Recientes</span>
                  </h4>
                  <ul className="m-0 list-none p-0 flex flex-col gap-1">
                    {recentTrackedItems.map(item => (
                      <li key={item.id} className="rounded-lg hover:bg-base-dim/25 transition-colors">
                        <div className="flex items-center justify-between gap-2 px-2.5 py-1.5">
                          <button
                            type="button"
                            onClick={() => handleItemClick(item)}
                            className="min-w-0 flex-1 flex items-center gap-2 border-0 bg-transparent p-0 text-left text-xs text-text-main cursor-pointer"
                          >
                            {getTypeIcon(item.type, 'w-3.5 h-3.5 stroke-[2] fill-none shrink-0')}
                            <span className="truncate font-medium">{item.text}</span>
                            {item.category && <CategoryBadge area={item.category} subCategory={item.subCategory} config={config} />}
                          </button>
                          <div className="shrink-0 flex items-center gap-1">
                            <button
                              type="button"
                              disabled={Boolean(activeTimer)}
                              onClick={() => onStartTimer(item.id)}
                              className={cn(
                                'w-6 h-6 flex items-center justify-center border-0 bg-transparent transition-colors',
                                activeTimer ? 'cursor-not-allowed opacity-35' : 'cursor-pointer text-text-dim hover:text-accent',
                              )}
                              title={activeTimer ? 'Finaliza o descarta el tracker actual' : 'Iniciar tracker'}
                              aria-label={`Reanudar tracker en ${item.text}`}
                            >
                              <Play className="w-3.5 h-3.5" />
                            </button>
                            <span className="w-5 h-5 shrink-0" aria-hidden="true" />
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {quickTrackItems.length === 0 && matchingCares.length === 0 && recentTrackedItems.length === 0 && !activeTimer && (
                <p className="px-2.5 py-1 text-[10px] text-text-dim">
                  Fija cuidados, tareas, hábitos o proyectos con <Zap className="inline w-3 h-3 text-amber-500 mx-0.5 align-text-bottom" aria-hidden="true" /> desde su menú para iniciarlos en 1 toque.
                </p>
              )}
            </div>
          )}
          
          {search.length > 0 && (
            <div className="flex flex-col gap-1 flex-1 overflow-y-auto pr-2 no-scrollbar mb-4 mt-2">
              {matchingCares.map(renderCareResult)}
              {filteredTasks.length === 0 && matchingCares.length === 0 ? (
                <div className="text-[10px] text-text-dim font-mono text-center uppercase py-4">Sin resultados</div>
              ) : (
                filteredTasks.map(t => {
                  const isContainer = t.type === 'Proyecto' || t.type === 'Rutina';
                  const isExpanded = expandedSearchContainerId === t.id;
                  return (
                    <section key={t.id} className="group w-full rounded-lg hover:bg-base-dim/30 transition-colors text-left">
                      <header className="flex items-center justify-between px-3 py-2">
                        <button
                          type="button"
                          onClick={() => handleItemClick(t)}
                          className="flex flex-col min-w-0 pr-2 flex-1 cursor-pointer hover:opacity-85 transition-opacity text-left bg-transparent border-0"
                        >
                          <strong className="truncate text-xs text-text-main font-medium flex items-center gap-2" title={t.text}>
                            {getTypeIcon(t.type, "w-3.5 h-3.5 stroke-[2] fill-none shrink-0")}
                            {t.text}
                            {isTaskEffectivelyPaused(t, tasks) && <small className="font-mono text-[8px] uppercase text-text-dim">En pausa</small>}
                          </strong>
                          {(t.category || t.subCategory) && (
                            <small className="scale-75 origin-left -mt-0.5 opacity-70">
                              <CategoryBadge area={t.category} subCategory={t.subCategory} config={config} />
                            </small>
                          )}
                        </button>
                        <nav aria-label={`Acciones de ${t.text}`} className="flex items-center opacity-100 md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100 transition-opacity shrink-0 gap-0.5 md:gap-1">
                          {isContainer && (
                            <button
                              type="button"
                              onClick={() => setExpandedSearchContainerId(isExpanded ? null : t.id)}
                              className="p-1.5 flex items-center justify-center bg-transparent border-none outline-none cursor-pointer"
                              title={isExpanded ? 'Ocultar descendientes rastreables' : 'Mostrar descendientes rastreables'}
                            >
                              <ChevronDown className={cn("w-4 h-4 text-text-dim transition-transform", isExpanded && "rotate-180")} />
                            </button>
                          )}
                          {canTrackTask(t, tasks, history) && (
                        <button
                          disabled={Boolean(activeTimer)}
                          onClick={(e) => { e.stopPropagation(); onStartTimer(t.id); setSearch(''); }}
                          className={cn(
                            "p-1.5 flex items-center justify-center bg-transparent border-none outline-none transition-colors",
                            activeTimer ? "cursor-not-allowed opacity-35" : "cursor-pointer"
                          )}
                          title={activeTimer ? 'Finaliza o descarta el tracker actual antes de iniciar otro' : 'Iniciar Timer'}
                        >
                          <Play className="w-4 h-4 text-text-dim hover:text-accent" />
                        </button>
                      )}
                      <button onClick={(e) => { e.stopPropagation(); handleEditClick(t); }} className="p-1.5 flex items-center justify-center bg-transparent cursor-pointer border-none outline-none transition-colors" title="Editar">
                        <Edit2 className="w-3.5 h-3.5 text-text-dim hover:text-text-main" />
                      </button>
                      <button onClick={(e) => { e.stopPropagation(); handleDeleteClick(t.id); }} className="p-1.5 flex items-center justify-center bg-transparent cursor-pointer border-none outline-none transition-colors" title="Eliminar">
                        <Trash2 className="w-3.5 h-3.5 text-text-dim hover:text-red-500" />
                      </button>
                      {isTaskEffectivelyPaused(t, tasks) ? (
                        onResumeTask && <button onClick={(e) => { e.stopPropagation(); onResumeTask(t.id); }} className="p-1.5 flex items-center justify-center bg-transparent cursor-pointer border-none outline-none" title="Reanudar"><Play className="w-3.5 h-3.5 text-text-dim hover:text-primary" /></button>
                      ) : (
                        onPauseTask && !t.completed && <button onClick={(e) => { e.stopPropagation(); onPauseTask(t.id); }} className="p-1.5 flex items-center justify-center bg-transparent cursor-pointer border-none outline-none" title="Pausar"><Pause className="w-3.5 h-3.5 text-text-dim hover:text-primary" /></button>
                      )}
                        </nav>
                      </header>
                      {isContainer && isExpanded && (
                        <ul className="list-none m-0 px-4 pb-2 border-t border-border-line/30">
                          {expandedSearchDescendants.length > 0 ? expandedSearchDescendants.map(descendant => (
                            <li key={descendant.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-2 border-b border-border-line/20 last:border-0">
                              <button
                                type="button"
                                onClick={() => handleItemClick(descendant)}
                                className="min-w-0 truncate text-[11px] text-text-main text-left bg-transparent border-0 cursor-pointer"
                              >
                                {descendant.text}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  onStartTimer(descendant.id);
                                  setSearch('');
                                  setExpandedSearchContainerId(null);
                                }}
                                className="p-1 bg-transparent border-0 cursor-pointer text-text-dim hover:text-accent"
                                title="Iniciar tracker"
                              >
                                <Play className="w-3.5 h-3.5" />
                              </button>
                            </li>
                          )) : (
                            <li className="py-2 text-[10px] text-text-dim">
                              No hay descendientes rastreables disponibles.
                            </li>
                          )}
                        </ul>
                      )}
                    </section>
                  );
                })
              )}
            </div>
          )}

          <div className="relative flex w-full items-center mt-1">
            <div className="absolute left-3 text-text-dim pointer-events-none">
              <Search className="w-4 h-4" />
            </div>
            <input
              type="text"
              placeholder="Buscar ítem o escribir para crear..."
              className="w-full h-11 pl-9 pr-12 text-xs bg-base-dim/20 text-text-main border border-border-line rounded-full focus:outline-none focus:border-[#a2b29f] transition-all placeholder:text-text-dim/70"
              value={search}
              onChange={e => setSearch(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter' && search.trim()) {
                  const normalizedSearch = search.trim().toLocaleLowerCase('es-ES');
                  const exactMatch = tasks.find(
                    task => task.text.toLocaleLowerCase('es-ES') === normalizedSearch,
                  );
                  if (exactMatch) {
                     handleItemClick(exactMatch);
                  } else {
                     const exactCare = careInventory?.cares.find(care => care.text.toLocaleLowerCase('es-ES') === normalizedSearch);
                     if (exactCare) { onOpenCare?.(exactCare.id); return; }
                     onAddTask({
                       userId: 'local_user',
                       text: search.trim(),
                       type: 'Tarea',
                       completed: false,
                       duracion: 0.5,
                       createdAt: new Date().toISOString()
                     });
                     setSearch('');
                  }
                }
              }}
            />
            {search.trim() && (
              <button
                type="button"
                onClick={() => {
                  setMode('createTask');
                }}
                className="absolute right-1 w-9 h-9 rounded-full bg-transparent hover:bg-base-dim/40 text-text-main flex items-center justify-center transition-all cursor-pointer border-0 outline-none"
                title="Crear nueva tarea"
              >
                <Plus className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      )}

      {mode === 'editTask' && editingTask && (
        <div className="flex flex-col animate-in fade-in flex-1 min-h-0 overflow-y-auto pr-2 mb-2 mt-2">
          <div className="flex items-center justify-between mb-2 shrink-0">
             <h3 className="text-[11px] uppercase tracking-widest text-text-dim font-mono">Editar Ítem</h3>
             <button onClick={() => { setMode('search'); setEditingTask(null); }} className="p-1.5 hover:bg-base-dim/40 rounded-lg transition-colors cursor-pointer bg-transparent border border-border-line/50 outline-none text-text-dim hover:text-text-main flex items-center gap-2">
                <ArrowLeft className="w-3.5 h-3.5" />
                <span className="text-[10px] font-medium uppercase tracking-wider">Volver</span>
             </button>
          </div>
          
          <UniversalItemForm
            initialData={editingTask}
            config={config}
            allTasks={tasks}
            onSave={(updates) => {
              onUpdateTask(editingTask.id, updates);
              setMode('search');
              setEditingTask(null);
            }}
            onCancel={() => {
              setMode('search');
              setEditingTask(null);
            }}
          />
        </div>
      )}

      {mode === 'createTask' && (
        <div className={cn(
          "flex flex-col animate-in fade-in pr-2 mb-2 mt-2",
          isMobileCreate ? "shrink-0" : "flex-1 min-h-0 overflow-y-auto",
        )}>
          <div className="flex items-center justify-between mb-2 shrink-0">
             <h3 className="text-[11px] uppercase tracking-widest text-text-dim font-mono">Crear Ítem</h3>
             <button onClick={() => setMode('search')} className="p-1.5 hover:bg-base-dim/40 rounded-lg transition-colors cursor-pointer bg-transparent border border-border-line/50 outline-none text-text-dim hover:text-text-main flex items-center gap-2">
                <ArrowLeft className="w-3.5 h-3.5" />
                <span className="text-[10px] font-medium uppercase tracking-wider">Volver</span>
             </button>
          </div>
          
          <UniversalItemForm
            defaultText={search.trim()}
            autoFocusName={!isMobileCreate}
            config={config}
            allTasks={tasks}
            onSave={(newTaskData) => {
              onAddTask({
                userId: 'placeholder',
                text: newTaskData.text || 'Sin título',
                type: newTaskData.type || 'Tarea',
                completed: false,
                createdAt: new Date().toISOString(),
                ...newTaskData
              });
              setMode('search');
              setSearch('');
            }}
            onCancel={() => setMode('search')}
          />
        </div>
      )}

    </div>
  );

  if (!isMobilePanel) return content;

  return (
    <div
      ref={mobilePanelRef}
      className={cn(
        "sm:hidden fixed bottom-[var(--mobile-nav-height,50px)] left-0 right-0 max-h-[min(85dvh,calc(100dvh_-_var(--mobile-nav-height,50px)))] bg-base shadow-[0_-10px_40px_rgba(0,0,0,0.1)] z-50 overflow-hidden animate-in slide-in-from-bottom duration-300",
        fitVisualViewport && "flex flex-col",
      )}
    >
      {content}
    </div>
  );
}
