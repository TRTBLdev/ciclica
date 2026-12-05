import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Calendar,
  ChevronDown,
  ChevronRight,
  Plus,
  Trash2,
  CheckCircle2,
  Repeat,
  Layers,
  Sparkles,
  Target,
  ArrowRight,
  Eye,
  Check,
  X,
  Compass,
  Clock,
  BookOpen,
  CheckSquare
} from 'lucide-react';
import { Config, AppTask, CareInventory, CareTarget, HistoryRecord, Intention, IntentionItem, IntentionScale, ProgressSnapshot } from '../types';
import { cn } from '../lib/utils';
import { formatLocalDate, parseLocalDate, findIntentionForPeriod } from '../domain/periodUtils';
import { getHistoryDateKey, getProjectForTask } from '../domain/workTracking';
import { calculateItemProgress } from '../domain/intentionProgress';
import { buildIntentionAreaWheel } from '../domain/areaWheel';
import DedicationChart from './DedicationChart';
import AreaWheelChart from './AreaWheelChart';
import Select from './ui/Select';

interface Props {
  careInventory?: CareInventory;
  config: Config | null;
  tasks: AppTask[];
  history: HistoryRecord[];
  progressSnapshots?: ProgressSnapshot[];
  intentions: Intention[];
  onAddIntention: (intention: Omit<Intention, 'id'>) => void;
  onUpdateIntention: (id: string, updates: Partial<Intention>) => void;
  onDeleteIntention: (id: string) => void;
  onUpdateTask?: (id: string, updates: Partial<AppTask>) => void;
  onAddTask?: (task: Omit<AppTask, 'id'>) => void;
}

type CareMetric = 'hours' | 'executions' | 'completion';

function renderCareMetric(
  allowsMilestone: boolean, metric: CareMetric, goal: number,
  onMetricChange: (metric: CareMetric) => void, onGoalChange: (goal: number) => void,
) {
  return <>
    <Select variant="underline" ariaLabel="Métrica del compromiso" value={metric}
      options={[
        { value: 'hours', label: 'Horas' }, { value: 'executions', label: 'Ejecuciones' },
        ...(allowsMilestone ? [{ value: 'completion', label: 'Hito' }] : []),
      ]} onChange={value => onMetricChange(value as CareMetric)} />
    {metric !== 'completion' && <label className="flex flex-wrap items-center gap-2 text-xs">
      {metric === 'hours' ? 'Horas totales' : 'Meta de ejecuciones'}
      <input type="number" min={metric === 'hours' ? 0.1 : 1} step={metric === 'hours' ? 'any' : 1}
        className="w-20 border-b border-border-line bg-base py-1 font-mono" required value={goal}
        onChange={event => onGoalChange(Number(event.target.value))} />
    </label>}
  </>;
}

interface QuarterInfo {
  key: 'Q1' | 'Q2' | 'Q3' | 'Q4';
  label: string;
  start: string;
  end: string;
  months: { name: string; monthIdx: number; start: string; end: string }[];
}

const MONTH_NAMES_ES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
];

export default function IntencionesPanelView({
  careInventory,
  config,
  tasks,
  history,
  progressSnapshots = [],
  intentions,
  onAddIntention,
  onUpdateIntention,
  onDeleteIntention,
  onAddTask,
}: Props) {
  const [activeMobileTab, setActiveMobileTab] = useState<'intenciones' | 'dedicacion'>('intenciones');

  // Derive Current Date & Year
  const today = useMemo(() => new Date(), []);
  const todayStr = useMemo(() => formatLocalDate(today), [today]);
  const currentYear = today.getFullYear();

  // Define the Year Range
  const yearStart = `${currentYear}-01-01`;
  const yearEnd = `${currentYear}-12-31`;

  // Define the 4 Quarters and their months
  const quarters: QuarterInfo[] = useMemo(() => {
    return [
      {
        key: 'Q1',
        label: `Q1 ${currentYear}`,
        start: `${currentYear}-01-01`,
        end: `${currentYear}-03-31`,
        months: [
          { name: 'Enero', monthIdx: 0, start: `${currentYear}-01-01`, end: `${currentYear}-01-31` },
          { name: 'Febrero', monthIdx: 1, start: `${currentYear}-02-01`, end: `${currentYear}-02-${currentYear % 4 === 0 ? 29 : 28}` },
          { name: 'Marzo', monthIdx: 2, start: `${currentYear}-03-01`, end: `${currentYear}-03-31` },
        ]
      },
      {
        key: 'Q2',
        label: `Q2 ${currentYear}`,
        start: `${currentYear}-04-01`,
        end: `${currentYear}-06-30`,
        months: [
          { name: 'Abril', monthIdx: 3, start: `${currentYear}-04-01`, end: `${currentYear}-04-30` },
          { name: 'Mayo', monthIdx: 4, start: `${currentYear}-05-01`, end: `${currentYear}-05-31` },
          { name: 'Junio', monthIdx: 5, start: `${currentYear}-06-01`, end: `${currentYear}-06-30` },
        ]
      },
      {
        key: 'Q3',
        label: `Q3 ${currentYear}`,
        start: `${currentYear}-07-01`,
        end: `${currentYear}-09-30`,
        months: [
          { name: 'Julio', monthIdx: 6, start: `${currentYear}-07-01`, end: `${currentYear}-07-31` },
          { name: 'Agosto', monthIdx: 7, start: `${currentYear}-08-01`, end: `${currentYear}-08-31` },
          { name: 'Septiembre', monthIdx: 8, start: `${currentYear}-09-01`, end: `${currentYear}-09-30` },
        ]
      },
      {
        key: 'Q4',
        label: `Q4 ${currentYear}`,
        start: `${currentYear}-10-01`,
        end: `${currentYear}-12-31`,
        months: [
          { name: 'Octubre', monthIdx: 9, start: `${currentYear}-10-01`, end: `${currentYear}-10-31` },
          { name: 'Noviembre', monthIdx: 10, start: `${currentYear}-11-01`, end: `${currentYear}-11-30` },
          { name: 'Diciembre', monthIdx: 11, start: `${currentYear}-12-01`, end: `${currentYear}-12-31` },
        ]
      },
    ];
  }, [currentYear]);

  // Identify current active quarter and month
  const currentQKey = useMemo(() => {
    const m = today.getMonth();
    if (m <= 2) return 'Q1';
    if (m <= 5) return 'Q2';
    if (m <= 8) return 'Q3';
    return 'Q4';
  }, [today]);

  const currentMonthIdx = today.getMonth();

  // Accordion open/close state
  const [yearExpanded, setYearExpanded] = useState(true);
  const [expandedQuarters, setExpandedQuarters] = useState<Record<string, boolean>>({
    [currentQKey]: true
  });
  const [expandedMonths, setExpandedMonths] = useState<Record<string, boolean>>({
    [MONTH_NAMES_ES[currentMonthIdx]]: true
  });

  // Selected period for DedicationChart & right column
  const currentQuarterInfo = quarters.find(q => q.key === currentQKey)!;
  const [selectedPeriod, setSelectedPeriod] = useState<{
    scale: IntentionScale;
    start: string;
    end: string;
    label: string;
  }>({
    scale: 'quarter',
    start: currentQuarterInfo.start,
    end: currentQuarterInfo.end,
    label: currentQuarterInfo.label
  });

  // Helper to get or save an intention for a period
  const getIntention = (scale: IntentionScale, start: string, end: string) => {
    return findIntentionForPeriod(intentions, scale, start, end);
  };

  const handleUpdateTheme = (scale: IntentionScale, start: string, end: string, newTheme: string) => {
    const existing = getIntention(scale, start, end);
    if (existing) {
      onUpdateIntention(existing.id, { theme: newTheme, updatedAt: new Date().toISOString() });
    } else {
      onAddIntention({
        userId: 'default_user',
        scale,
        periodStart: start,
        periodEnd: end,
        theme: newTheme,
        items: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    }
  };

  const handleAddItemToQuarter = (quarterStart: string, quarterEnd: string, newItem: IntentionItem) => {
    const existing = getIntention('quarter', quarterStart, quarterEnd);
    if (existing) {
      onUpdateIntention(existing.id, {
        items: [...existing.items, newItem],
        updatedAt: new Date().toISOString()
      });
    } else {
      onAddIntention({
        userId: 'default_user',
        scale: 'quarter',
        periodStart: quarterStart,
        periodEnd: quarterEnd,
        items: [newItem],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    }
  };

  const handleDeleteItemFromQuarter = (quarterStart: string, quarterEnd: string, itemId: string) => {
    const existing = getIntention('quarter', quarterStart, quarterEnd);
    if (!existing) return;
    onUpdateIntention(existing.id, {
      items: existing.items.filter(i => i.id !== itemId),
      updatedAt: new Date().toISOString()
    });
  };

  const handleUpdateItemInQuarter = (quarterStart: string, quarterEnd: string, itemId: string, updates: Partial<IntentionItem>) => {
    const existing = getIntention('quarter', quarterStart, quarterEnd);
    if (!existing) return;
    onUpdateIntention(existing.id, {
      items: existing.items.map(i => i.id === itemId ? { ...i, ...updates } : i),
      updatedAt: new Date().toISOString()
    });
  };

  // State for Add Commitment Form modal/inline
  const [addingCommitmentQ, setAddingCommitmentQ] = useState<string | null>(null);
  const [commitmentType, setCommitmentType] = useState<'routine_habit' | 'hours' | 'counter' | 'milestone' | 'care'>('routine_habit');
  const [careTargetKey, setCareTargetKey] = useState('');
  const [careMetric, setCareMetric] = useState<CareMetric>('hours');
  const [careGoal, setCareGoal] = useState(1);
  const [editingCare, setEditingCare] = useState<{ ownerId: string; itemId: string; metric: CareMetric; target: string; goal: number }>();

  // Routine / Habit
  const [selectedRoutineHabitId, setSelectedRoutineHabitId] = useState<string>('');
  const [routineTargetPercent, setRoutineTargetPercent] = useState<number>(80);

  // Hours
  const [hoursTargetKind, setHoursTargetKind] = useState<'area' | 'project' | 'task'>('area');
  const [selectedHoursTargetId, setSelectedHoursTargetId] = useState<string>('');
  const [hoursPacing, setHoursPacing] = useState<'weekly' | 'total'>('weekly');
  const [hoursValue, setHoursValue] = useState<number>(4);

  // Counter
  const [counterTaskId, setCounterTaskId] = useState<string>('');
  const [counterName, setCounterName] = useState<string>('');
  const [counterTarget, setCounterTarget] = useState<number>(500);
  const [counterUnit, setCounterUnit] = useState<string>('páginas');
  const [isCreatingNewCounterTask, setIsCreatingNewCounterTask] = useState<boolean>(false);
  const [newCounterTaskCategory, setNewCounterTaskCategory] = useState<string>('MIND');

  // Milestone
  const [milestoneKind, setMilestoneKind] = useState<'standalone_task' | 'project_milestone' | 'project_complete'>('standalone_task');
  const [selectedMilestoneTaskId, setSelectedMilestoneTaskId] = useState<string>('');
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');

  // State for logging pages on counter cards
  const [loggingPagesItemId, setLoggingPagesItemId] = useState<string | null>(null);
  const [pagesToAdd, setPagesToAdd] = useState<number>(10);

  const areaNames = useMemo(() => Object.keys(config?.areas || {}), [config]);
  const routines = useMemo(() => tasks.filter(t => t.type === 'Rutina'), [tasks]);
  const standaloneHabits = useMemo(() => tasks.filter(t => t.type === 'Hábito' && !t.parentId), [tasks]);
  const allHabitsAndRoutines = useMemo(() => [
    ...routines.map(r => ({ id: r.id, text: r.text, category: r.category, typeLabel: 'Rutina' })),
    ...tasks.filter(t => t.type === 'Hábito').map(h => ({ id: h.id, text: h.text, category: h.category, typeLabel: 'Hábito' }))
  ], [routines, tasks]);
  const projects = useMemo(() => tasks.filter(t => t.type === 'Proyecto'), [tasks]);
  const standaloneTasks = useMemo(() => tasks.filter(t => t.type === 'Tarea' && !t.parentId), [tasks]);
  const projectTasks = useMemo(() => {
    if (!selectedProjectId) return [];
    return tasks.filter(t => t.parentId === selectedProjectId);
  }, [tasks, selectedProjectId]);
  const trackableTasks = useMemo(() => tasks.filter(t => t.type === 'Tarea' || t.type === 'Hábito'), [tasks]);
  const careOptions: (CareTarget & { category: string; key: string })[] = [
    ...(careInventory?.spaces ?? []).map(item => ({ kind: 'space' as const, id: item.id, label: item.name, category: item.category, key: 'space:' + item.id })),
    ...(careInventory?.assets ?? []).map(item => ({ kind: 'asset' as const, id: item.id, label: item.name, category: item.category, key: 'asset:' + item.id })),
    ...(careInventory?.cares ?? []).map(item => ({ kind: 'care' as const, id: item.id, label: item.text, category: item.category, key: 'care:' + item.id })),
  ];
  const careSelector = (value: string, onChange: (value: string) => void, previous?: CareTarget) => <Select
    variant="underline" searchable ariaLabel="Seleccionar espacio, activo o cuidado"
    value={value} onChange={onChange} options={[
      { value: '', label: 'Elegir ficha' },
      ...careOptions.map(target => ({
        value: target.key, label: target.label, group: target.category + ' · ' + ({ space: 'Espacios', asset: 'Activos', care: 'Cuidados' })[target.kind],
      })),
      ...(previous && !careOptions.some(option => option.key === previous.kind + ':' + previous.id)
        ? [{ value: previous.kind + ':' + previous.id, label: previous.label + ' (ficha no disponible)' }] : []),
    ]} />;

  const submitNewCommitment = (q: QuarterInfo) => {
    let newItem: IntentionItem | null = null;

    if (commitmentType === 'care') {
      const target = careOptions.find(option => option.key === careTargetKey);
      if (!target || (careMetric === 'completion' && target.kind !== 'care')) return;
      if (careMetric === 'hours' && (!Number.isFinite(careGoal) || careGoal <= 0)) return;
      if (careMetric === 'executions' && (!Number.isInteger(careGoal) || careGoal < 1)) return;
      newItem = {
        id: crypto.randomUUID(), targetType: careMetric,
        careTarget: { kind: target.kind, id: target.id, label: target.label }, areaName: target.category,
        ...(careMetric === 'hours' ? { targetHours: careGoal } : {}),
        ...(careMetric === 'executions' ? { targetCount: careGoal } : {}),
      };
    } else if (commitmentType === 'routine_habit') {
      const targetId = selectedRoutineHabitId || allHabitsAndRoutines[0]?.id;
      if (!targetId) return;
      const targetTask = tasks.find(t => t.id === targetId);
      newItem = {
        id: `ii_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
        targetType: 'consistency',
        taskId: targetId,
        areaName: targetTask?.category || 'General',
        targetPercent: routineTargetPercent || 80,
      };
    } else if (commitmentType === 'hours') {
      if (hoursTargetKind === 'area') {
        const area = selectedHoursTargetId || areaNames[0] || 'General';
        newItem = {
          id: `ii_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
          targetType: 'hours',
          areaName: area,
          hoursPacing,
          weeklyHours: hoursPacing === 'weekly' ? (hoursValue || 4) : undefined,
          targetHours: hoursPacing === 'total' ? (hoursValue || 50) : undefined,
        };
      } else if (hoursTargetKind === 'project') {
        const projId = selectedHoursTargetId || projects[0]?.id;
        if (!projId) return;
        const proj = projects.find(p => p.id === projId);
        newItem = {
          id: `ii_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
          targetType: 'hours',
          projectId: projId,
          areaName: proj?.category || 'General',
          hoursPacing,
          weeklyHours: hoursPacing === 'weekly' ? (hoursValue || 4) : undefined,
          targetHours: hoursPacing === 'total' ? (hoursValue || 50) : undefined,
        };
      } else {
        const taskId = selectedHoursTargetId || trackableTasks[0]?.id;
        if (!taskId) return;
        const task = tasks.find(t => t.id === taskId);
        newItem = {
          id: `ii_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
          targetType: 'hours',
          taskId: taskId,
          areaName: task?.category || 'General',
          hoursPacing,
          weeklyHours: hoursPacing === 'weekly' ? (hoursValue || 4) : undefined,
          targetHours: hoursPacing === 'total' ? (hoursValue || 50) : undefined,
        };
      }
    } else if (commitmentType === 'counter') {
      let finalTaskId = counterTaskId;
      let finalTitle = counterName.trim();

      if (isCreatingNewCounterTask && onAddTask && finalTitle) {
        const newTaskId = `task_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
        onAddTask({
          userId: 'default_user',
          text: finalTitle,
          type: 'Hábito',
          category: newCounterTaskCategory || 'MIND',
          completed: false,
          createdAt: new Date().toISOString()
        });
        finalTaskId = newTaskId;
      }

      const linkedTask = tasks.find(t => t.id === finalTaskId);
      if (!finalTitle && linkedTask) {
        finalTitle = linkedTask.text;
      }

      newItem = {
        id: `ii_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
        targetType: 'counter',
        taskId: finalTaskId || undefined,
        counterName: finalTitle || 'Contador',
        currentCount: 0,
        targetCount: counterTarget || 500,
        unitLabel: counterUnit.trim() || 'páginas',
        areaName: linkedTask?.category || newCounterTaskCategory || 'General',
      };
    } else if (commitmentType === 'milestone') {
      if (milestoneKind === 'standalone_task') {
        const taskId = selectedMilestoneTaskId || standaloneTasks[0]?.id;
        if (!taskId) return;
        const task = tasks.find(t => t.id === taskId);
        newItem = {
          id: `ii_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
          targetType: 'completion',
          taskId: taskId,
          areaName: task?.category || 'General',
        };
      } else if (milestoneKind === 'project_milestone') {
        const projId = selectedProjectId || projects[0]?.id;
        const taskId = selectedMilestoneTaskId || projectTasks[0]?.id;
        if (!projId || !taskId) return;
        const proj = projects.find(p => p.id === projId);
        newItem = {
          id: `ii_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
          targetType: 'completion',
          projectId: projId,
          taskId: taskId,
          areaName: proj?.category || 'General',
        };
      } else {
        const projId = selectedProjectId || projects[0]?.id;
        if (!projId) return;
        const proj = projects.find(p => p.id === projId);
        newItem = {
          id: `ii_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
          targetType: 'completion',
          projectId: projId,
          areaName: proj?.category || 'General',
        };
      }
    }

    if (!newItem) return;

    handleAddItemToQuarter(q.start, q.end, newItem);
    setAddingCommitmentQ(null);
    setSelectedRoutineHabitId('');
    setSelectedHoursTargetId('');
    setCounterTaskId('');
    setCounterName('');
    setIsCreatingNewCounterTask(false);
    setSelectedMilestoneTaskId('');
    setSelectedProjectId('');
    setCareTargetKey('');
  };

  // Calculation helpers for real-time progress of commitments
  const calculateCommitmentProgress = (item: IntentionItem, periodStart: string, periodEnd: string) => {
    const prog = calculateItemProgress(item, tasks, history, periodStart, periodEnd, intentions, progressSnapshots);

    if (prog.type === 'consistency' && prog.consistency) {
      const c = prog.consistency;
      const isDone = c.current >= c.target;
      const label = c.isCycleScore
        ? `Cumplimiento de ciclo`
        : c.unit === '%' && c.uniqueDays !== undefined && c.totalDaysElapsed !== undefined
          ? `${c.uniqueDays} de ${c.totalDaysElapsed} días`
          : `${c.current} de ${c.target} días`;
      return {
        current: c.current,
        target: c.target,
        unit: c.unit,
        label,
        percentProgress: Math.round(c.percent),
        isDone
      };
    }

    if (prog.type === 'hours' && prog.hours) {
      const h = prog.hours;
      const isDone = h.current >= h.target;
      let label = `${h.current.toFixed(1)} de ${h.target} h dedicadas`;
      if (h.pacing === 'weekly' && h.weeklyHours) {
        const s = parseLocalDate(periodStart);
        const e = parseLocalDate(periodEnd);
        const now = new Date();
        const effectiveEnd = now < e ? now : e;
        const elapsedDays = Math.max(1, Math.round((effectiveEnd.getTime() - s.getTime()) / (1000 * 60 * 60 * 24)) + 1);
        const elapsedWeeks = Math.max(1, elapsedDays / 7);
        const currentWeeklyAvg = h.current / elapsedWeeks;
        label = `${h.current.toFixed(1)} h (${currentWeeklyAvg.toFixed(1)} h/sem, meta: ${h.weeklyHours} h/sem)`;
      }
      return {
        current: h.current,
        target: h.target,
        unit: 'h',
        label,
        percentProgress: Math.round(h.percent),
        isDone
      };
    }

    if (prog.type === 'counter' && prog.counter) {
      const cnt = prog.counter;
      return {
        current: cnt.current,
        target: cnt.target,
        unit: cnt.unit,
        hoursSpent: cnt.hoursSpent,
        label: `${cnt.current} / ${cnt.target} ${cnt.unit}${cnt.hoursSpent > 0 ? ` · ${cnt.hoursSpent.toFixed(1)} h dedicadas` : ''}`,
        percentProgress: cnt.percent,
        isDone: cnt.isDone
      };
    }

    if (prog.type === 'completion' && prog.completion) {
      const cmp = prog.completion;
      return {
        current: cmp.current,
        target: cmp.target,
        unit: cmp.unit,
        label: cmp.target > 1
          ? `${cmp.current}/${cmp.target} ${cmp.unit} (${cmp.percent}%)`
          : cmp.completed ? 'Completado' : 'Pendiente',
        percentProgress: cmp.percent,
        isDone: cmp.completed
      };
    }

    return { current: 0, target: 1, unit: '', label: 'Sin datos', percentProgress: 0, isDone: false };
  };

  const renderCareCommitment = (owner: Intention, item: IntentionItem) => {
    const target = item.careTarget!;
    const progress = calculateCommitmentProgress(item, owner.periodStart, owner.periodEnd);
    const draft = editingCare?.itemId === item.id && editingCare.ownerId === owner.id ? editingCare : undefined;
    const metric = item.targetType === 'hours' || item.targetType === 'executions' ? item.targetType : 'completion';
    const targetKey = target.kind + ':' + target.id;
    const selected = draft && careOptions.find(option => option.key === draft.target);
    const valid = draft && (selected || draft.target === targetKey)
      && (draft.metric !== 'completion' || (selected ?? target).kind === 'care')
      && (draft.metric === 'completion' || (Number.isFinite(draft.goal) && draft.goal > 0
        && (draft.metric !== 'executions' || Number.isInteger(draft.goal))));
    return <div key={owner.id + ':' + item.id} className="min-w-0 space-y-1.5 py-1">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-2">
          {metric === 'hours' ? <Clock className="size-3.5 shrink-0 text-text-dim" /> : metric === 'executions'
            ? <Repeat className="size-3.5 shrink-0 text-text-dim" /> : <CheckSquare className="size-3.5 shrink-0 text-text-dim" />}
          <div className="min-w-0">
            <div className="break-words text-xs font-medium text-text-main">{target.label}</div>
            <div className="font-mono text-[10px] text-text-dim">{progress.label}</div>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2 text-[10px] text-text-dim">
          {progress.isDone && <span className="font-mono text-emerald-600">Cumplido</span>}
          <button type="button" className="underline" aria-label={'Editar compromiso: ' + target.label}
            onClick={() => setEditingCare({ ownerId: owner.id, itemId: item.id, metric, target: targetKey, goal: item.targetHours ?? item.targetCount ?? 1 })}>Editar</button>
          <button type="button" aria-label={'Eliminar compromiso: ' + target.label}
            onClick={() => onUpdateIntention(owner.id, {
              items: owner.items.filter(candidate => candidate.id !== item.id),
              linkedItems: owner.linkedItems?.filter(link => link.parentItemId !== item.id),
              updatedAt: new Date().toISOString(),
            })}><Trash2 className="size-3" /></button>
        </div>
      </div>
      {draft && <form className="space-y-3 border-l border-border-line pl-3" onSubmit={event => {
        event.preventDefault();
        if (!valid) return;
        onUpdateIntention(owner.id, {
          items: owner.items.map(candidate => candidate.id !== item.id ? candidate : {
            ...candidate, targetType: draft.metric,
            careTarget: selected ? { kind: selected.kind, id: selected.id, label: selected.label } : target,
            areaName: selected?.category ?? candidate.areaName,
            targetHours: draft.metric === 'hours' ? draft.goal : undefined,
            targetCount: draft.metric === 'executions' ? draft.goal : undefined,
          }),
          updatedAt: new Date().toISOString(),
        });
        setEditingCare(undefined);
      }}>
        {careSelector(draft.target, value => setEditingCare({ ...draft, target: value,
          metric: draft.metric === 'completion' && !value.startsWith('care:') ? 'hours' : draft.metric }), target)}
        {draft.target && renderCareMetric(draft.target.startsWith('care:'), draft.metric, draft.goal,
          metric => setEditingCare({ ...draft, metric, goal: 1 }), goal => setEditingCare({ ...draft, goal }))}
        <div className="flex gap-3 text-xs">
          <button type="button" onClick={() => setEditingCare(undefined)}>Cancelar</button>
          <button type="submit" className="font-semibold text-primary disabled:opacity-40" disabled={!valid}>Guardar cambios</button>
        </div>
      </form>}
    </div>;
  };

  const customCarePeriods = intentions.filter(intention => intention.items.some(item => item.careTarget)
    && !quarters.some(q => intention.scale === 'quarter' && intention.periodStart === q.start && intention.periodEnd === q.end));

  // Year intention
  const yearIntention = getIntention('year', yearStart, yearEnd);
  const selectedIntention = getIntention(selectedPeriod.scale, selectedPeriod.start, selectedPeriod.end);
  const intentionAreaWheel = buildIntentionAreaWheel(
    config,
    selectedIntention,
    tasks,
    history,
    intentions,
    progressSnapshots,
  );
  const areaColors = Object.fromEntries(
    Object.entries(config?.areas || {}).map(([area, value]) => [area, typeof value === 'string' ? value : value.color]),
  );

  return (
    <div className="space-y-8 pb-20">
      {/* Mobile Segmented Toggle (Sticky) */}
      <div className="lg:hidden sticky top-0 z-20 bg-base/95 backdrop-blur-sm pt-2 pb-3 border-b border-border-line/30">
        <div className="flex bg-base-dim/20 p-0.5 max-w-sm mx-auto">
          <button
            type="button"
            onClick={() => setActiveMobileTab('intenciones')}
            className={cn(
              "flex-1 py-1.5 text-xs font-sans tracking-wide transition-all",
              activeMobileTab === 'intenciones'
                ? "bg-base text-text-main font-medium border-b border-text-main"
                : "text-text-dim hover:text-text-main"
            )}
          >
            Intenciones
          </button>
          <button
            type="button"
            onClick={() => setActiveMobileTab('dedicacion')}
            className={cn(
              "flex-1 py-1.5 text-xs font-sans tracking-wide transition-all",
              activeMobileTab === 'dedicacion'
                ? "bg-base text-text-main font-medium border-b border-text-main"
                : "text-text-dim hover:text-text-main"
            )}
          >
            Dedicación Real
          </button>
        </div>
      </div>

      {/* Main Grid: 2 Columns on Desktop, completely open without boxes */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start w-full">
        {/* LEFT COLUMN: The Hierarchical Intention Tree (Open Notebook) */}
        <div className={cn(
          "space-y-8 lg:col-span-7",
          activeMobileTab === 'dedicacion' ? "hidden lg:block" : "block"
        )}>
          {/* LEVEL 1: YEAR SECTION (Open) */}
          <div className="space-y-4">
            <div
              className="flex items-center justify-between cursor-pointer group select-none py-1"
              onClick={() => setYearExpanded(!yearExpanded)}
            >
              <div className="flex items-center gap-2.5">
                <div className="w-4 h-4 flex items-center justify-center text-text-dim group-hover:text-text-main transition-colors">
                  {yearExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono text-text-main font-medium">
                      Año {currentYear}
                    </span>
                    <span className="text-[10px] font-mono text-text-dim px-1.5 py-0.2 bg-base-dim/30">
                      Visión vital
                    </span>
                  </div>
                  <h2 className="text-base font-sans font-light text-text-main mt-0.5">
                    Norte estratégico y áreas prioritarias
                  </h2>
                </div>
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedPeriod({
                    scale: 'year',
                    start: yearStart,
                    end: yearEnd,
                    label: `Año ${currentYear}`
                  });
                }}
                className={cn(
                  "px-2 py-0.5 text-xs font-sans flex items-center gap-1.5 transition-colors",
                  selectedPeriod.scale === 'year'
                    ? "text-text-main font-medium underline underline-offset-4"
                    : "text-text-dim hover:text-text-main"
                )}
                title="Ver dedicación del año en el panel lateral"
              >
                <Eye className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Dedicación</span>
              </button>
            </div>

            {yearExpanded && (
              <div className="pl-6 space-y-6 pt-1">
                {/* Year Narrative Theme */}
                <div className="space-y-1">
                  <label className="text-xs font-sans text-text-dim flex items-center gap-1.5">
                    <Compass className="w-3.5 h-3.5 text-text-main/70" /> Norte narrativo del año
                  </label>
                  <textarea
                    defaultValue={yearIntention?.theme || ''}
                    onBlur={(e) => handleUpdateTheme('year', yearStart, yearEnd, e.target.value)}
                    placeholder="¿Cuál es la brújula o propósito central de este año? (ej. Año de consolidación, salud integral y ritmos sostenibles...)"
                    className="w-full bg-transparent border-b border-border-line/40 rounded-none p-2 text-sm font-sans text-text-main focus:outline-none focus:border-text-main transition-colors resize-none h-20 placeholder:text-text-dim/40 leading-relaxed"
                  />
                </div>

                {/* Panorama of the 4 Quarters: Open 4-column layout */}
                <div className="space-y-2 pt-1">
                  <div className="text-xs font-sans text-text-dim">
                    Panorama de cuartos ({currentYear})
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-6 pt-1">
                    {quarters.map(q => {
                      const qIntention = getIntention('quarter', q.start, q.end);
                      const isCurrent = q.key === currentQKey;
                      const hasTheme = !!qIntention?.theme;
                      const itemsCount = qIntention?.items?.length || 0;
                      const items = qIntention?.items || [];
                      const doneCount = items.filter(it => calculateCommitmentProgress(it, q.start, q.end).isDone).length;
                      const pct = items.length > 0 ? Math.round((doneCount / items.length) * 100) : 0;

                      return (
                        <div
                          key={q.key}
                          className="flex flex-col justify-between gap-1 text-left"
                        >
                          <div className="flex justify-between items-center">
                            <span className="text-xs font-mono font-medium text-text-main">{q.key}</span>
                            {isCurrent && (
                              <span className="text-[9px] font-mono uppercase tracking-wider text-text-dim font-medium">
                                En curso
                              </span>
                            )}
                          </div>
                          <p className="text-xs font-sans text-text-dim line-clamp-1 italic">
                            {hasTheme ? `"${qIntention.theme}"` : 'Sin definir'}
                          </p>
                          <div className="flex items-center justify-between text-[10px] font-mono text-text-dim mt-1">
                            <span>{itemsCount} {itemsCount === 1 ? 'compromiso' : 'compromisos'}</span>
                            {itemsCount > 0 && <span>{pct}%</span>}
                          </div>
                          <div className="w-full bg-border-line/20 h-[1.5px] mt-1 overflow-hidden">
                            <div className="bg-text-main/60 h-full transition-all duration-300" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* LEVEL 2: QUARTERS (Open Sections with Indentation) */}
          <div className="space-y-6 pt-2">
            <h3 className="text-xs font-sans text-text-dim border-b border-border-line/20 pb-2">
              Cuartos del año · Metas de 90 días
            </h3>

            {quarters.map(q => {
              const isCurrentQ = q.key === currentQKey;
              const isExpanded = !!expandedQuarters[q.key];
              const qIntention = getIntention('quarter', q.start, q.end);
              const commitments = [
                ...(qIntention?.items ?? []).map(item => ({ owner: qIntention!, item })),
                ...intentions.filter(owner => owner.id !== qIntention?.id && owner.scale === 'quarter'
                  && owner.periodStart === q.start && owner.periodEnd === q.end)
                  .flatMap(owner => owner.items.filter(item => item.careTarget).map(item => ({ owner, item }))),
              ];
              const isSelectedForDedication = selectedPeriod.scale === 'quarter' && selectedPeriod.start === q.start;

              return (
                <div key={q.key} className="space-y-4">
                  {/* Quarter Header */}
                  <div
                    className="flex items-center justify-between cursor-pointer select-none py-1 group"
                    onClick={() => setExpandedQuarters(prev => ({ ...prev, [q.key]: !prev[q.key] }))}
                  >
                    <div className="flex items-center gap-2.5">
                      <div className="w-4 h-4 flex items-center justify-center text-text-dim group-hover:text-text-main transition-colors">
                        {isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-medium text-sm text-text-main">{q.label}</span>
                          {isCurrentQ && (
                            <span className="text-[9px] font-mono uppercase tracking-wider text-text-dim px-1.5 py-0.2 bg-base-dim/40 font-medium">
                              En curso
                            </span>
                          )}
                          <span className="text-[10px] font-mono text-text-dim hidden sm:inline">
                            ({q.start.slice(5)} a {q.end.slice(5)})
                          </span>
                        </div>
                        {qIntention?.theme && (
                          <div className="text-xs font-sans text-text-dim italic mt-0.5 line-clamp-1">
                            "{qIntention.theme}"
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedPeriod({
                            scale: 'quarter',
                            start: q.start,
                            end: q.end,
                            label: q.label
                          });
                        }}
                        className={cn(
                          "px-2 py-0.5 text-xs font-sans flex items-center gap-1 transition-colors",
                          isSelectedForDedication
                            ? "text-text-main font-medium underline underline-offset-4"
                            : "text-text-dim hover:text-text-main"
                        )}
                        title="Ver dedicación de este cuarto en el panel lateral"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Dedicación</span>
                      </button>
                    </div>
                  </div>

                  {/* Quarter Content (Indented) */}
                  {isExpanded && (
                    <div className="pl-6 space-y-6 pt-1">
                      {/* Quarter Theme Input */}
                      <div className="space-y-1">
                        <label className="text-xs font-sans text-text-dim flex items-center gap-1.5">
                          <Compass className="w-3.5 h-3.5 text-text-main/70" /> Norte del cuarto ({q.key})
                        </label>
                        <input
                          type="text"
                          defaultValue={qIntention?.theme || ''}
                          onBlur={(e) => handleUpdateTheme('quarter', q.start, q.end, e.target.value)}
                          placeholder="Foco de este trimestre (ej. 90 días de consistencia en rutinas base y batchcooking)"
                          className="w-full bg-transparent border-b border-border-line/40 rounded-none py-1.5 text-xs font-sans text-text-main focus:outline-none focus:border-text-main transition-colors placeholder:text-text-dim/40"
                        />
                      </div>

                      {/* Quarter Commitments */}
                      <div className="space-y-3">
                        <div className="flex justify-between items-center">
                          <div className="flex items-center gap-2">
                            <Target className="w-3.5 h-3.5 text-text-main/70" />
                            <h4 className="text-xs font-sans font-medium text-text-main">
                              Compromisos del cuarto ({commitments.length})
                            </h4>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setAddingCommitmentQ(q.key);
                              setSelectedRoutineHabitId(routines[0]?.id || '');
                              setSelectedProjectId(projects[0]?.id || '');
                            }}
                            className="inline-flex items-center gap-1 text-xs font-sans text-text-dim hover:text-text-main cursor-pointer"
                          >
                            <Plus className="w-3 h-3" /> Añadir compromiso
                          </button>
                        </div>

                        {/* Add Commitment Form (Open & Indented) */}
                        {addingCommitmentQ === q.key && (
                          <div className="py-3 space-y-4 animate-in fade-in duration-150 pl-2">
                            <div className="flex justify-between items-center border-b border-border-line/20 pb-2">
                              <span className="text-xs font-sans font-medium text-text-main">
                                Nuevo compromiso para {q.key}
                              </span>
                              <button
                                type="button"
                                onClick={() => setAddingCommitmentQ(null)}
                                className="text-text-dim hover:text-text-main cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            {/* 4 Tabs: Charcoal Underline style */}
                            <div className="flex flex-wrap border-b border-border-line/30 gap-x-6 gap-y-2">
                              <button
                                type="button"
                                onClick={() => setCommitmentType('routine_habit')}
                                className={cn(
                                  "pb-2 text-xs font-sans transition-all flex items-center gap-1.5 cursor-pointer border-b-2",
                                  commitmentType === 'routine_habit'
                                    ? "border-text-main text-text-main font-medium"
                                    : "border-transparent text-text-dim hover:text-text-main"
                                )}
                              >
                                <Repeat className="w-3.5 h-3.5 text-text-main/70" /> Hábito / Rutina
                              </button>
                              <button
                                type="button"
                                onClick={() => setCommitmentType('hours')}
                                className={cn(
                                  "pb-2 text-xs font-sans transition-all flex items-center gap-1.5 cursor-pointer border-b-2",
                                  commitmentType === 'hours'
                                    ? "border-text-main text-text-main font-medium"
                                    : "border-transparent text-text-dim hover:text-text-main"
                                )}
                              >
                                <Clock className="w-3.5 h-3.5 text-text-main/70" /> Horas
                              </button>
                              <button
                                type="button"
                                onClick={() => setCommitmentType('counter')}
                                className={cn(
                                  "pb-2 text-xs font-sans transition-all flex items-center gap-1.5 cursor-pointer border-b-2",
                                  commitmentType === 'counter'
                                    ? "border-text-main text-text-main font-medium"
                                    : "border-transparent text-text-dim hover:text-text-main"
                                )}
                              >
                                <BookOpen className="w-3.5 h-3.5 text-text-main/70" /> Contador
                              </button>
                              <button
                                type="button"
                                onClick={() => setCommitmentType('milestone')}
                                className={cn(
                                  "pb-2 text-xs font-sans transition-all flex items-center gap-1.5 cursor-pointer border-b-2",
                                  commitmentType === 'milestone'
                                    ? "border-text-main text-text-main font-medium"
                                    : "border-transparent text-text-dim hover:text-text-main"
                                )}
                              >
                                <CheckSquare className="w-3.5 h-3.5 text-text-main/70" /> Hito / Proyecto
                              </button>
                              {careOptions.length > 0 && <button type="button" aria-pressed={commitmentType === 'care'}
                                className={cn('border-b-2 pb-2 text-xs', commitmentType === 'care' ? 'border-text-main' : 'border-transparent text-text-dim')}
                                onClick={() => { setCommitmentType('care'); setCareTargetKey(''); setCareMetric('hours'); setCareGoal(1); }}>Espacios, activos y cuidados</button>}
                            </div>
                            {commitmentType === 'care' && <div className="space-y-3">
                              {careSelector(careTargetKey, value => {
                                setCareTargetKey(value);
                                if (careMetric === 'completion' && !value.startsWith('care:')) setCareMetric('hours');
                              })}
                              {careTargetKey && renderCareMetric(careTargetKey.startsWith('care:'), careMetric, careGoal,
                                metric => { setCareMetric(metric); setCareGoal(1); }, setCareGoal)}
                            </div>}

                            {/* Tab 1: Routine / Habit */}
                            {commitmentType === 'routine_habit' && (
                              <div className="space-y-3 pt-1 animate-in fade-in duration-150">
                                <div className="space-y-1">
                                  <label className="text-[10px] font-mono text-text-dim uppercase">Seleccionar Rutina o Hábito</label>
                                  <Select
                                    variant="underline"
                                    size="sm"
                                    searchable={true}
                                    ariaLabel="Seleccionar Rutina o Hábito"
                                    value={selectedRoutineHabitId || allHabitsAndRoutines[0]?.id || ''}
                                    onChange={setSelectedRoutineHabitId}
                                    options={[
                                      ...routines.map(r => ({
                                        value: r.id,
                                        label: `${r.text} (${r.category || 'Sin Área'})`,
                                        group: 'Rutinas',
                                      })),
                                      ...tasks.filter(t => t.type === 'Hábito').map(h => ({
                                        value: h.id,
                                        label: `${h.text} (${h.category || 'Sin Área'})`,
                                        group: 'Hábitos',
                                      })),
                                    ]}
                                  />
                                </div>

                                <div className="space-y-1">
                                  <label className="text-[10px] font-mono text-text-dim uppercase">
                                    Porcentaje Mínimo de Consistencia (%)
                                  </label>
                                  <div className="flex items-center gap-3">
                                    <input
                                      type="number"
                                      min={10}
                                      max={100}
                                      step={5}
                                      value={routineTargetPercent}
                                      onChange={(e) => setRoutineTargetPercent(Number(e.target.value))}
                                      className="w-24 bg-transparent border-b border-border-line/40 rounded-none py-1 text-xs font-mono text-text-main focus:outline-none focus:border-text-main"
                                    />
                                    <span className="text-[11px] font-sans text-text-dim">
                                      (Meta de ritmo: cumplir al menos el {routineTargetPercent}% del período)
                                    </span>
                                  </div>
                                </div>
                              </div>
                            )}

                            {/* Tab 2: Hours */}
                            {commitmentType === 'hours' && (
                              <div className="space-y-3 pt-1 animate-in fade-in duration-150">
                                <div className="space-y-1">
                                  <label className="text-[10px] font-mono text-text-dim uppercase">¿A qué vinculas el tiempo?</label>
                                  <div className="flex gap-4 pt-0.5">
                                    <button
                                      type="button"
                                      onClick={() => { setHoursTargetKind('area'); setSelectedHoursTargetId(areaNames[0] || ''); }}
                                      className={cn(
                                        "text-xs font-sans pb-1 transition-all cursor-pointer border-b",
                                        hoursTargetKind === 'area' ? "border-text-main font-medium text-text-main" : "border-transparent text-text-dim hover:text-text-main"
                                      )}
                                    >
                                      Área Vital
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => { setHoursTargetKind('project'); setSelectedHoursTargetId(projects[0]?.id || ''); }}
                                      className={cn(
                                        "text-xs font-sans pb-1 transition-all cursor-pointer border-b",
                                        hoursTargetKind === 'project' ? "border-text-main font-medium text-text-main" : "border-transparent text-text-dim hover:text-text-main"
                                      )}
                                    >
                                      Proyecto
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => { setHoursTargetKind('task'); setSelectedHoursTargetId(trackableTasks[0]?.id || ''); }}
                                      className={cn(
                                        "text-xs font-sans pb-1 transition-all cursor-pointer border-b",
                                        hoursTargetKind === 'task' ? "border-text-main font-medium text-text-main" : "border-transparent text-text-dim hover:text-text-main"
                                      )}
                                    >
                                      Hábito / Tarea
                                    </button>
                                  </div>
                                </div>

                                <div className="space-y-1">
                                  <label className="text-[10px] font-mono text-text-dim uppercase">
                                    {hoursTargetKind === 'area' ? 'Seleccionar Área' : hoursTargetKind === 'project' ? 'Seleccionar Proyecto' : 'Seleccionar Tarea o Hábito'}
                                  </label>
                                  {hoursTargetKind === 'area' && (
                                    <Select
                                      variant="underline"
                                      size="sm"
                                      searchable={true}
                                      ariaLabel="Seleccionar Área"
                                      value={selectedHoursTargetId || areaNames[0] || ''}
                                      onChange={setSelectedHoursTargetId}
                                      options={areaNames.map(a => ({ value: a, label: a }))}
                                    />
                                  )}
                                  {hoursTargetKind === 'project' && (
                                    <Select
                                      variant="underline"
                                      size="sm"
                                      searchable={true}
                                      ariaLabel="Seleccionar Proyecto"
                                      value={selectedHoursTargetId || projects[0]?.id || ''}
                                      onChange={setSelectedHoursTargetId}
                                      options={projects.map(p => ({
                                        value: p.id,
                                        label: `${p.text} (${p.category || 'Sin Área'})`,
                                      }))}
                                    />
                                  )}
                                  {hoursTargetKind === 'task' && (
                                    <Select
                                      variant="underline"
                                      size="sm"
                                      searchable={true}
                                      ariaLabel="Seleccionar Tarea o Hábito"
                                      value={selectedHoursTargetId || trackableTasks[0]?.id || ''}
                                      onChange={setSelectedHoursTargetId}
                                      options={trackableTasks.map(t => ({
                                        value: t.id,
                                        label: `${t.text} (${t.type} · ${t.category || 'Sin Área'})`,
                                      }))}
                                    />
                                  )}
                                </div>

                                <div className="grid grid-cols-2 gap-4">
                                  <div className="space-y-1">
                                    <label className="text-[10px] font-mono text-text-dim uppercase">Modalidad de Meta</label>
                                    <Select
                                      variant="underline"
                                      size="sm"
                                      ariaLabel="Modalidad de Meta"
                                      value={hoursPacing}
                                      onChange={(val) => {
                                        const p = val as 'weekly' | 'total';
                                        setHoursPacing(p);
                                        setHoursValue(p === 'weekly' ? 4 : 50);
                                      }}
                                      options={[
                                        { value: 'weekly', label: 'Ritmo semanal (h/sem)' },
                                        { value: 'total', label: 'Total en el período (h)' },
                                      ]}
                                    />
                                  </div>

                                  <div className="space-y-1">
                                    <label className="text-[10px] font-mono text-text-dim uppercase">
                                      {hoursPacing === 'weekly' ? 'Horas por semana' : 'Horas totales'}
                                    </label>
                                    <input
                                      type="number"
                                      min={0.5}
                                      step={0.5}
                                      value={hoursValue}
                                      onChange={(e) => setHoursValue(Number(e.target.value))}
                                      className="w-full bg-transparent border-b border-border-line/40 rounded-none py-1 text-xs font-mono text-text-main focus:outline-none focus:border-text-main"
                                    />
                                  </div>
                                </div>
                              </div>
                            )}

                            {/* Tab 3: Counter (Books, Pages, Modules) */}
                            {commitmentType === 'counter' && (
                              <div className="space-y-3 pt-1 animate-in fade-in duration-150">
                                <div className="space-y-1">
                                  <div className="flex justify-between items-center">
                                    <label className="text-[10px] font-mono text-text-dim uppercase">
                                      Tarea / Hábito asociado (para activar timer ⏱️)
                                    </label>
                                    <button
                                      type="button"
                                      onClick={() => setIsCreatingNewCounterTask(!isCreatingNewCounterTask)}
                                      className="text-[10px] font-mono text-text-dim hover:text-text-main cursor-pointer underline"
                                    >
                                      {isCreatingNewCounterTask ? "Elegir existente" : "+ Crear nueva tarea"}
                                    </button>
                                  </div>

                                  {isCreatingNewCounterTask ? (
                                    <div className="space-y-2 py-1">
                                      <input
                                        type="text"
                                        placeholder="Nombre del libro o actividad (ej. Leer 'El infinito en un junco')"
                                        value={counterName}
                                        onChange={(e) => setCounterName(e.target.value)}
                                        className="w-full bg-transparent border-b border-border-line/40 pb-1 text-xs font-sans text-text-main focus:outline-none focus:border-text-main"
                                      />
                                      <div className="flex items-center gap-2">
                                        <span className="text-[10px] font-mono text-text-dim uppercase">Área:</span>
                                        <Select
                                          variant="underline"
                                          size="sm"
                                          searchable={true}
                                          ariaLabel="Área de la nueva tarea"
                                          value={newCounterTaskCategory}
                                          onChange={setNewCounterTaskCategory}
                                          options={areaNames.map(a => ({ value: a, label: a }))}
                                          className="w-auto min-w-[120px] font-mono"
                                        />
                                      </div>
                                    </div>
                                  ) : (
                                    <Select
                                      variant="underline"
                                      size="sm"
                                      searchable={true}
                                      ariaLabel="Tarea o hábito asociado"
                                      value={counterTaskId || trackableTasks[0]?.id || ''}
                                      onChange={(val) => {
                                        setCounterTaskId(val);
                                        const t = tasks.find(task => task.id === val);
                                        if (t) setCounterName(t.text);
                                      }}
                                      options={trackableTasks.map(t => ({
                                        value: t.id,
                                        label: `${t.text} (${t.category || 'Sin Área'})`,
                                      }))}
                                    />
                                  )}
                                </div>

                                <div className="grid grid-cols-2 gap-4">
                                  <div className="space-y-1">
                                    <label className="text-[10px] font-mono text-text-dim uppercase">Meta Cuantitativa Total</label>
                                    <input
                                      type="number"
                                      min={1}
                                      value={counterTarget}
                                      onChange={(e) => setCounterTarget(Number(e.target.value))}
                                      placeholder="500"
                                      className="w-full bg-transparent border-b border-border-line/40 rounded-none py-1 text-xs font-mono text-text-main focus:outline-none focus:border-text-main"
                                    />
                                  </div>

                                  <div className="space-y-1">
                                    <label className="text-[10px] font-mono text-text-dim uppercase">Unidad de Medida</label>
                                    <input
                                      type="text"
                                      value={counterUnit}
                                      onChange={(e) => setCounterUnit(e.target.value)}
                                      placeholder="páginas, capítulos, etc."
                                      className="w-full bg-transparent border-b border-border-line/40 rounded-none py-1 text-xs font-sans text-text-main focus:outline-none focus:border-text-main"
                                    />
                                  </div>
                                </div>
                              </div>
                            )}

                            {/* Tab 4: Milestone / Project */}
                            {commitmentType === 'milestone' && (
                              <div className="space-y-3 pt-1 animate-in fade-in duration-150">
                                <div className="space-y-1">
                                  <label className="text-[10px] font-mono text-text-dim uppercase">Tipo de Meta</label>
                                  <div className="flex gap-4 pt-0.5">
                                    <button
                                      type="button"
                                      onClick={() => setMilestoneKind('standalone_task')}
                                      className={cn(
                                        "text-xs font-sans pb-1 transition-all cursor-pointer border-b",
                                        milestoneKind === 'standalone_task' ? "border-text-main font-medium text-text-main" : "border-transparent text-text-dim hover:text-text-main"
                                      )}
                                    >
                                      Tarea Suelta
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setMilestoneKind('project_milestone')}
                                      className={cn(
                                        "text-xs font-sans pb-1 transition-all cursor-pointer border-b",
                                        milestoneKind === 'project_milestone' ? "border-text-main font-medium text-text-main" : "border-transparent text-text-dim hover:text-text-main"
                                      )}
                                    >
                                      Hito de Proyecto
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setMilestoneKind('project_complete')}
                                      className={cn(
                                        "text-xs font-sans pb-1 transition-all cursor-pointer border-b",
                                        milestoneKind === 'project_complete' ? "border-text-main font-medium text-text-main" : "border-transparent text-text-dim hover:text-text-main"
                                      )}
                                    >
                                      Proyecto Entero
                                    </button>
                                  </div>
                                </div>

                                {milestoneKind === 'standalone_task' && (
                                  <div className="space-y-1">
                                    <label className="text-[10px] font-mono text-text-dim uppercase">Seleccionar Tarea Suelta</label>
                                    <Select
                                      variant="underline"
                                      size="sm"
                                      searchable={true}
                                      ariaLabel="Seleccionar Tarea Suelta"
                                      value={selectedMilestoneTaskId || standaloneTasks[0]?.id || ''}
                                      onChange={setSelectedMilestoneTaskId}
                                      options={standaloneTasks.map(t => ({
                                        value: t.id,
                                        label: `${t.text} (${t.category || 'Sin Área'}) ${t.completed ? '✓' : ''}`.trim(),
                                      }))}
                                    />
                                  </div>
                                )}

                                {milestoneKind === 'project_milestone' && (
                                  <div className="space-y-3">
                                    <div className="space-y-1">
                                      <label className="text-[10px] font-mono text-text-dim uppercase">Seleccionar Proyecto</label>
                                      <Select
                                        variant="underline"
                                        size="sm"
                                        searchable={true}
                                        ariaLabel="Seleccionar Proyecto"
                                        value={selectedProjectId || projects[0]?.id || ''}
                                        onChange={(val) => {
                                          setSelectedProjectId(val);
                                          setSelectedMilestoneTaskId('');
                                        }}
                                        options={projects.map(p => ({
                                          value: p.id,
                                          label: `${p.text} (${p.category || 'Sin Área'})`,
                                        }))}
                                      />
                                    </div>
                                    <div className="space-y-1">
                                      <label className="text-[10px] font-mono text-text-dim uppercase">Tarea Clave / Hito del Proyecto</label>
                                      <Select
                                        variant="underline"
                                        size="sm"
                                        searchable={true}
                                        ariaLabel="Tarea Clave / Hito del Proyecto"
                                        value={selectedMilestoneTaskId || projectTasks[0]?.id || ''}
                                        onChange={setSelectedMilestoneTaskId}
                                        options={projectTasks.map(m => ({
                                          value: m.id,
                                          label: `${m.text} ${m.completed ? '(Completada)' : ''}`.trim(),
                                        }))}
                                      />
                                    </div>
                                  </div>
                                )}

                                {milestoneKind === 'project_complete' && (
                                  <div className="space-y-1">
                                    <label className="text-[10px] font-mono text-text-dim uppercase">Seleccionar Proyecto</label>
                                    <Select
                                      variant="underline"
                                      size="sm"
                                      searchable={true}
                                      ariaLabel="Seleccionar Proyecto"
                                      value={selectedProjectId || projects[0]?.id || ''}
                                      onChange={setSelectedProjectId}
                                      options={projects.map(p => ({
                                        value: p.id,
                                        label: `${p.text} (${p.category || 'Sin Área'})`,
                                      }))}
                                    />
                                  </div>
                                )}
                              </div>
                            )}

                            <div className="flex justify-end gap-3 pt-2">
                              <button
                                type="button"
                                onClick={() => setAddingCommitmentQ(null)}
                                className="px-3 py-1 text-xs font-sans text-text-dim hover:text-text-main cursor-pointer"
                              >
                                Cancelar
                              </button>
                              <button
                                type="button"
                                onClick={() => submitNewCommitment(q)}
                                className="px-3 py-1 bg-text-main text-base text-xs font-sans font-medium hover:bg-text-main/90 transition-colors cursor-pointer"
                              >
                                Guardar compromiso
                              </button>
                            </div>
                          </div>
                        )}

                        {/* List of Commitments (Open Rows) */}
                        {commitments.length === 0 ? (
                          <div className="py-3 text-xs font-sans text-text-dim italic">
                            No has definido compromisos para {q.key}.
                          </div>
                        ) : (
                          <div className="space-y-3 pt-1">
                            {commitments.map(({ owner, item }) => {
                              if (item.careTarget) return renderCareCommitment(owner, item);
                              const prog = calculateCommitmentProgress(item, q.start, q.end);
                              const taskObj = tasks.find(t => t.id === (item.taskId || item.projectId));
                              const title = item.careTarget?.label || item.counterName || taskObj?.text || item.areaName || 'Compromiso';

                              let icon = <Repeat className="w-3.5 h-3.5 text-text-main/70" />;
                              if (item.targetType === 'hours') {
                                icon = <Clock className="w-3.5 h-3.5 text-text-main/70" />;
                              } else if (item.targetType === 'counter') {
                                icon = <BookOpen className="w-3.5 h-3.5 text-text-main/70" />;
                              } else if (item.targetType === 'completion') {
                                icon = item.projectId && !item.taskId ? <Layers className="w-3.5 h-3.5 text-text-main/70" /> : <CheckSquare className="w-3.5 h-3.5 text-text-main/70" />;
                              }

                              return (
                                <div
                                  key={item.id}
                                  className="space-y-1.5 py-1 group"
                                >
                                  <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-2">
                                      <div className="text-text-main/70">
                                        {icon}
                                      </div>
                                      <div>
                                        <div className="text-xs font-medium text-text-main">
                                          {title}
                                        </div>
                                        <div className="text-[10px] font-mono text-text-dim">
                                          {prog.label}
                                        </div>
                                      </div>
                                    </div>

                                    <div className="flex items-center gap-2">
                                      {prog.isDone ? (
                                        <span className="inline-flex items-center gap-1 text-[9px] font-mono text-emerald-600 font-medium">
                                          <Check className="w-3 h-3" /> Cumplido
                                        </span>
                                      ) : (
                                        <span className="text-[10px] font-mono text-text-dim">
                                          {prog.unit === '%' ? `${prog.current}% / ${prog.target}%` : `${prog.current} / ${prog.target} ${prog.unit}`}
                                        </span>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteItemFromQuarter(q.start, q.end, item.id)}
                                        className="text-text-dim/40 hover:text-red-500 p-1 transition-colors cursor-pointer"
                                        title="Eliminar compromiso"
                                      >
                                        <Trash2 className="w-3 h-3" />
                                      </button>
                                    </div>
                                  </div>

                                  {/* Counter quick-log action */}
                                  {item.targetType === 'counter' && (
                                    <div className="pt-0.5">
                                      {loggingPagesItemId === item.id ? (
                                        <div className="flex items-center gap-2 py-1">
                                          <span className="text-[10px] font-mono text-text-dim">Sumar:</span>
                                          <input
                                            type="number"
                                            value={pagesToAdd}
                                            onChange={(e) => setPagesToAdd(Number(e.target.value))}
                                            className="w-14 bg-transparent border-b border-border-line/40 px-1 py-0.5 text-xs font-mono text-text-main focus:outline-none focus:border-text-main"
                                          />
                                          <span className="text-[10px] font-mono text-text-dim">{item.unitLabel || 'páginas'}</span>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              const newCount = (item.currentCount || 0) + pagesToAdd;
                                              const now = new Date();
                                              handleUpdateItemInQuarter(q.start, q.end, item.id, {
                                                currentCount: newCount,
                                                counterEntries: [
                                                  ...(item.counterEntries || []),
                                                  {
                                                    id: `counter_${now.getTime()}_${Math.random().toString(36).slice(2, 8)}`,
                                                    date: formatLocalDate(now),
                                                    delta: pagesToAdd,
                                                    createdAt: now.toISOString(),
                                                  },
                                                ],
                                              });
                                              setLoggingPagesItemId(null);
                                            }}
                                            className="px-2 py-0.5 bg-text-main text-base text-[10px] font-mono font-medium cursor-pointer"
                                          >
                                            Guardar
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => setLoggingPagesItemId(null)}
                                            className="text-[10px] font-mono text-text-dim hover:text-text-main cursor-pointer"
                                          >
                                            Cancelar
                                          </button>
                                        </div>
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setLoggingPagesItemId(item.id);
                                            setPagesToAdd(10);
                                          }}
                                          className="text-[10px] font-mono text-text-dim hover:text-text-main flex items-center gap-1 cursor-pointer underline"
                                        >
                                          <Plus className="w-3 h-3" /> Registrar {item.unitLabel || 'páginas'}
                                        </button>
                                      )}
                                    </div>
                                  )}

                                  {/* Progress bar hairline */}
                                  <div className="w-full bg-border-line/20 h-[1.5px] overflow-hidden">
                                    <div
                                      className={cn(
                                        "h-full transition-all duration-300",
                                        prog.isDone ? "bg-emerald-600" : "bg-text-main/60"
                                      )}
                                      style={{ width: `${Math.min(100, prog.percentProgress)}%` }}
                                    />
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {/* LEVEL 3: MONTHS NESTED INSIDE THIS QUARTER (Open & Indented) */}
                      <div className="space-y-3 pt-3 border-t border-border-line/20">
                        <h5 className="text-xs font-sans text-text-dim">
                          Meses de {q.key} · Foco y avance mensual
                        </h5>

                        <div className="space-y-3">
                          {q.months.map(m => {
                            const isCurrentMonth = m.monthIdx === currentMonthIdx;
                            const isMonthExpanded = !!expandedMonths[m.name];
                            const monthIntention = getIntention('cycle', m.start, m.end);
                            const isMonthSelected = selectedPeriod.scale === 'cycle' && selectedPeriod.start === m.start;

                            return (
                              <div key={m.name} className="space-y-2">
                                <div
                                  className="flex items-center justify-between cursor-pointer py-1 group select-none"
                                  onClick={() => setExpandedMonths(prev => ({ ...prev, [m.name]: !prev[m.name] }))}
                                >
                                  <div className="flex items-center gap-2.5">
                                    <div className="w-4 h-4 flex items-center justify-center text-text-dim group-hover:text-text-main transition-colors">
                                      {isMonthExpanded ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                    </div>
                                    <span className="text-xs font-mono font-medium text-text-main">{m.name}</span>
                                    {isCurrentMonth && (
                                      <span className="text-[8px] font-mono uppercase tracking-wider text-text-dim px-1.5 py-0.2 bg-base-dim/40 font-medium">
                                        Mes Actual
                                      </span>
                                    )}
                                    {monthIntention?.theme && (
                                      <span className="text-xs font-sans text-text-dim italic line-clamp-1 ml-2">
                                        "{monthIntention.theme}"
                                      </span>
                                    )}
                                  </div>

                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSelectedPeriod({
                                        scale: 'cycle',
                                        start: m.start,
                                        end: m.end,
                                        label: `${m.name} ${currentYear}`
                                      });
                                    }}
                                    className={cn(
                                      "text-[10px] font-sans flex items-center gap-1 transition-colors",
                                      isMonthSelected
                                        ? "text-text-main font-medium underline underline-offset-4"
                                        : "text-text-dim hover:text-text-main"
                                    )}
                                    title="Ver dedicación de este mes"
                                  >
                                    <Eye className="w-3 h-3" />
                                    <span className="hidden sm:inline">Dedicación</span>
                                  </button>
                                </div>

                                {isMonthExpanded && (
                                  <div className="pl-6 space-y-3 pt-1">
                                    {/* Monthly Theme */}
                                    <div className="space-y-1">
                                      <label className="text-[10px] font-mono text-text-dim flex items-center gap-1">
                                        <Compass className="w-2.5 h-2.5 text-text-main/70" /> Foco de {m.name}
                                      </label>
                                      <input
                                        type="text"
                                        defaultValue={monthIntention?.theme || ''}
                                        onBlur={(e) => handleUpdateTheme('cycle', m.start, m.end, e.target.value)}
                                        placeholder={`Norte temático para ${m.name}...`}
                                        className="w-full bg-transparent border-b border-border-line/40 rounded-none py-1 text-xs font-sans text-text-main focus:outline-none focus:border-text-main transition-colors"
                                      />
                                    </div>

                                    {/* Month Operational Breakdown of Quarter Commitments */}
                                    {commitments.length > 0 && (
                                      <div className="space-y-1.5 pt-1">
                                        <span className="text-[10px] font-mono text-text-dim">
                                          Avance de metas del cuarto en {m.name}
                                        </span>
                                        <div className="space-y-1">
                                          {commitments.map(({ owner, item }) => {
                                            const monthProg = calculateCommitmentProgress(item, m.start, m.end);
                                            const taskObj = tasks.find(t => t.id === (item.taskId || item.projectId));
                                            return (
                                              <div key={owner.id + ':' + item.id} className="flex justify-between items-center text-xs font-sans text-text-main py-0.5">
                                                <span className="truncate pr-2">{item.careTarget?.label || taskObj?.text || item.areaName}</span>
                                                <span className="text-[10px] font-mono text-text-dim shrink-0">
                                                  {monthProg.isDone ? (
                                                    <span className="text-emerald-600 font-medium">Cumplido</span>
                                                  ) : (
                                                    item.careTarget ? `${monthProg.current} / ${monthProg.target} ${monthProg.unit}` : `${monthProg.current}% / ${monthProg.target}%`
                                                  )}
                                                </span>
                                              </div>
                                            );
                                          })}
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          {customCarePeriods.length > 0 && <section className="space-y-4">
            <h3 className="border-b border-border-line/20 pb-2 text-xs text-text-dim">Períodos personalizados</h3>
            {customCarePeriods.map(owner => <div key={owner.id} className="space-y-2 pl-6">
              <h4 className="font-mono text-xs text-text-main">{owner.periodStart} a {owner.periodEnd}</h4>
              {owner.items.filter(item => item.careTarget).map(item => renderCareCommitment(owner, item))}
            </div>)}
          </section>}
        </div>

        {/* RIGHT COLUMN: Dedicated Sticky Dedication & Progress Mirror (Open) */}
        <div className={cn(
          "lg:col-span-5 lg:sticky lg:top-6 space-y-6",
          activeMobileTab === 'intenciones' ? "hidden lg:block" : "block"
        )}>
          <div className="border-b border-border-line/30 pb-3">
            <span className="text-[10px] font-mono uppercase tracking-wider text-text-dim font-medium">
              Espejo de dedicación real
            </span>
            <div className="flex justify-between items-baseline mt-0.5">
              <h3 className="text-base font-sans font-light text-text-main">
                {selectedPeriod.label}
              </h3>
              <span className="text-[10px] font-mono text-text-dim">
                {selectedPeriod.start} / {selectedPeriod.end}
              </span>
            </div>
          </div>

          <AreaWheelChart
            title="Avance de áreas"
            description="Promedio del avance normalizado de los compromisos del período seleccionado. Las áreas sin compromisos permanecen visibles."
            scaleLabel="0–100 · promedio de compromisos"
            data={intentionAreaWheel.data}
            areaColors={areaColors}
            emptyMessage="No hay compromisos en el período seleccionado."
            unassignedLabel={intentionAreaWheel.unassignedCount > 0
              ? `${intentionAreaWheel.unassignedCount} ${intentionAreaWheel.unassignedCount === 1 ? 'compromiso' : 'compromisos'} sin área configurada.`
              : undefined}
          />

          {/* Render DedicationChart for the selected period */}
          <DedicationChart
            config={config || ({} as Config)}
            tasks={tasks}
            history={history}
            periodStart={selectedPeriod.start}
            periodEnd={selectedPeriod.end}
          />
        </div>
      </div>
    </div>
  );
}
