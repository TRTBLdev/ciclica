import { closeCareRecord, emptyInventory, readInventory } from '../domain/care';
import { mergeInventory, validateInventory } from '../data/careInventory';
import type { CareInventory, CareItem } from '../types';
import { useState, useEffect } from 'react';
import { createDefaultConfig, createDemoTasks } from '../data/defaults';
import { getDataKeys, getLocal, setLocal, recoverLocalWrite, writeLocalBatch } from '../data/storage';
import { AppTask, Config, HistoryRecord, Intention, ProgressSnapshot } from '../types';
import { migrateDatabase } from '../data/migration';
import { attachHistoryContext, preserveHistoryBeforeTaskDeletion } from '../domain/historyContext';
import { formatDateOnly, getCalendarCycleRange, isRoutineConfigured, parseDateOnly } from '../domain/recurrenceProgress';
import {
  applyRecurringHistoryContext,
  reconcileSnapshotsAfterHistoryDelete,
  reconcileSnapshotsAfterHistoryEdit,
  sanitizeOrphanedSnapshots,
} from '../domain/historyEditing';
import {
  createHabitResultSnapshot,
  getAutomaticHabitProgress,
  getExpiredHabitOccurrenceRanges,
  getHabitOccurrenceRange,
  getHabitResultsInRange,
  getRoutineCycleProgress,
} from '../domain/occurrenceResults';
import { duplicateTaskTree } from '../domain/taskDuplication';
import { isTaskEffectivelyPaused, pauseTaskRecord, resumeTaskRecord, wasTaskPausedAtPeriodEnd } from '../domain/pause';

export function useData(userId: string) {
  const [inventory, setInventory] = useState(emptyInventory);
  const [config, setConfig] = useState<Config | null>(null);
  const [tasks, setTasks] = useState<AppTask[]>([]);
  const [history, setHistory] = useState<HistoryRecord[]>([]);
  const [progressSnapshots, setProgressSnapshots] = useState<ProgressSnapshot[]>([]);
  const [intentions, setIntentions] = useState<Intention[]>([]);
  const [loading, setLoading] = useState(true);
  const [snapshotRollDay, setSnapshotRollDay] = useState('');
  const [calendarDay, setCalendarDay] = useState(() => formatDateOnly(new Date()));

  useEffect(() => {
    const timer = window.setInterval(() => setCalendarDay(formatDateOnly(new Date())), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  // In local-first mode, all users store data in localStorage under 'local_user' namespace or their specific userId.
  const effectiveUserId = userId || 'local_user';

  useEffect(() => {
    // --- LOCAL-FIRST OFFLINE MODE ---
    const keys = getDataKeys(effectiveUserId);
    let rawTasks = getLocal<any[]>(keys.tasks, []);
    recoverLocalWrite(effectiveUserId);
    setInventory(getLocal(keys.inventory, emptyInventory()));
    const rawConfig = getLocal<any>(keys.config, null);
    const rawHistory = getLocal<any[]>(keys.history, []);
    const rawProgressSnapshots = getLocal<ProgressSnapshot[]>(keys.progressSnapshots, []);
    const rawIntentions = getLocal<Intention[]>(keys.intentions, []);

    if (rawTasks.length === 0 && !rawConfig) {
      // Pre-load clean defaults on absolute first run.
      rawTasks = createDemoTasks(effectiveUserId);
    }

    const migrated = migrateDatabase({
      config: rawConfig || createDefaultConfig(effectiveUserId),
      tasks: rawTasks,
      history: rawHistory
    });

    const sanitizedSnapshots = sanitizeOrphanedSnapshots(rawProgressSnapshots, migrated.tasks, migrated.history);

    setConfig(migrated.config);
    setTasks(migrated.tasks);
    setHistory(migrated.history);
    setProgressSnapshots(sanitizedSnapshots);
    setIntentions(rawIntentions);

    // Persist migrated clean state.
    setLocal(keys.config, migrated.config);
    setLocal(keys.tasks, migrated.tasks);
    setLocal(keys.history, migrated.history);
    setLocal(keys.progressSnapshots, sanitizedSnapshots);
    setLocal(keys.intentions, rawIntentions);

    setLoading(false);
  }, [effectiveUserId]);

  useEffect(() => {
    if (loading || snapshotRollDay === calendarDay || tasks.length === 0) return;
    setSnapshotRollDay(calendarDay);
    const yesterday = new Date();
    yesterday.setHours(0, 0, 0, 0);
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayKey = formatDateOnly(yesterday);
    const additions: ProgressSnapshot[] = [];
    const changes: { id: string; updates: Partial<AppTask> }[] = [];
    const existing = new Set(progressSnapshots.map(snapshot => (
      `${snapshot.kind}:${snapshot.taskId}:${snapshot.periodStart}:${snapshot.periodEnd}:${snapshot.resolvedAt || snapshot.periodEnd}`
    )));
    const addSnapshot = (snapshot: Omit<ProgressSnapshot, 'id'>, id: string) => {
      const key = `${snapshot.kind}:${snapshot.taskId}:${snapshot.periodStart}:${snapshot.periodEnd}:${snapshot.resolvedAt || snapshot.periodEnd}`;
      if (existing.has(key)) return;
      additions.push({ id, ...snapshot });
      existing.add(key);
    };

    tasks
      .filter(task => task.type === 'Hábito' && !task.parentId && task.appearanceMode !== 'quota' && !task.quotaTarget)
      .forEach(habit => {
        const ranges = getExpiredHabitOccurrenceRanges(habit, tasks, yesterday);
        ranges.forEach((range, index) => {
          if (wasTaskPausedAtPeriodEnd(habit, tasks, range.end)) return;
          if (progressSnapshots.some(snapshot => snapshot.kind === 'habit-period'
            && snapshot.taskId === habit.id
            && snapshot.periodStart === range.start
            && snapshot.periodEnd === range.end)) return;
          const checklistBelongsToRange = habit.checklistCycleStart === range.start
            || (!habit.checklistCycleStart
              && !!habit.checklist?.some(item => item.done)
              && index === ranges.length - 1);
          const progress = habit.checklist?.length && !checklistBelongsToRange
            ? 0
            : getAutomaticHabitProgress(habit, history, range);
          addSnapshot(
            createHabitResultSnapshot(habit, range, progress, range.end, 'period-end'),
            `progress_roll_${habit.id}_${range.start}_${range.end}`,
          );
        });

        if (habit.checklistCycleStart && habit.checklistCycleStart < calendarDay
          && !isTaskEffectivelyPaused(habit, tasks)) {
          const currentRange = getHabitOccurrenceRange(habit, tasks, calendarDay);
          if (habit.checklistCycleStart !== currentRange.start) {
            changes.push({
              id: habit.id,
              updates: {
                checklistCycleStart: undefined,
                checklist: habit.checklist?.map(item => ({ ...item, done: false })),
              },
            });
          }
        }
      });

    tasks.filter(isRoutineConfigured).forEach(routine => {
      const anchor = parseDateOnly(routine.routineCycleAnchorDate || new Date());
      const cursor = new Date(anchor);
      let safety = 0;
      while (cursor <= yesterday && safety < 7300) {
        const dateKey = formatDateOnly(cursor);
        const cycle = getCalendarCycleRange(routine.routineCycleFrequency, routine.routineCycleUnit, cursor);
        if (cycle.end === dateKey && !wasTaskPausedAtPeriodEnd(routine, tasks, cycle.end)) {
          const habits = tasks.filter(task => task.type === 'Hábito' && task.parentId === routine.id);
          habits.forEach(habit => {
            if (wasTaskPausedAtPeriodEnd(habit, tasks, cycle.end)) return;
            const target = Math.max(1, habit.objetivoPorCiclo || 1);
            const cycleSnapshots = [...progressSnapshots, ...additions];
            const closed = getHabitResultsInRange(habit, history, cycleSnapshots, cycle)
              .filter(result => result.status !== 'missed').length;
            const checklistBelongsToCycle = habit.checklistCycleStart === cycle.start
              || (!habit.checklistCycleStart && !!habit.checklist?.some(item => item.done));
            const progress = habit.checklist?.length && !checklistBelongsToCycle
              ? 0
              : getAutomaticHabitProgress(habit, history, cycle);
            if (closed < target && progress > 0) {
              addSnapshot(
                createHabitResultSnapshot(habit, cycle, progress, cycle.end, 'period-end'),
                `progress_roll_${routine.id}_${habit.id}_${cycle.end}`,
              );
            }
            if (habit.checklistCycleStart === cycle.start && cycle.end <= yesterdayKey) {
              changes.push({
                id: habit.id,
                updates: {
                  checklistCycleStart: undefined,
                  checklist: habit.checklist?.map(item => ({ ...item, done: false })),
                },
              });
            }
          });

          const alreadyClosed = progressSnapshots.some(snapshot => snapshot.kind === 'routine-cycle'
            && snapshot.taskId === routine.id
            && snapshot.periodStart === cycle.start
            && snapshot.periodEnd === cycle.end);
          if (!alreadyClosed) {
            const progress = getRoutineCycleProgress(
              routine,
              tasks,
              history,
              [...progressSnapshots, ...additions],
              cycle.end,
            );
            addSnapshot({
              userId: effectiveUserId,
              kind: 'routine-cycle',
              taskId: routine.id,
              taskSnapshotText: routine.text,
              periodStart: cycle.start,
              periodEnd: cycle.end,
              resolvedAt: cycle.end,
              progressPercent: progress,
              resultStatus: progress >= 100 ? 'complete' : progress > 0 ? 'partial' : 'missed',
              resolutionSource: 'period-end',
              wasCompleted: progress > 0,
              createdAt: `${cycle.end}T23:59:59`,
            }, `progress_roll_${routine.id}_${cycle.end}_cycle`);
          }
        }
        cursor.setDate(cursor.getDate() + 1);
        safety += 1;
      }
    });

    if (additions.length > 0) {
      setProgressSnapshots(prev => {
        const next = [...prev, ...additions];
        setLocal(getDataKeys(effectiveUserId).progressSnapshots, next);
        return next;
      });
    }
    if (changes.length > 0) {
      const uniqueChanges = new Map(changes.map(change => [change.id, change]));
      setTasks(previous => {
        const next = previous.map(task => {
          const change = uniqueChanges.get(task.id);
          return change ? { ...task, ...change.updates, updatedAt: new Date().toISOString() } : task;
        });
        setLocal(getDataKeys(effectiveUserId).tasks, next);
        return next;
      });
    }
  }, [calendarDay, loading, snapshotRollDay, tasks, history, progressSnapshots, effectiveUserId]);

  const updateConfig = async (updates: Partial<Config>, rename?: { from: string; to: string }) => {
    if (!config) return;
    const updatedAt = new Date().toISOString();
    const next = { ...config, ...updates, updatedAt };
    if (!updates.areas) {
      setLocal(getDataKeys(effectiveUserId).config, next);
      setConfig(next);
      return;
    }
    const removed = Object.keys(config.areas).filter(area => !Object.hasOwn(updates.areas!, area));
    if (rename && (Object.hasOwn(config.areas, rename.to) || !Object.hasOwn(next.areas, rename.to))) {
      throw new Error('Ya existe un Área con ese nombre.');
    }
    if (removed.some(area => area !== rename?.from && [...inventory.spaces, ...inventory.assets].some(item => item.category === area))) {
      throw new Error('Mueve las fichas de Espacios y Activos antes de eliminar el Área.');
    }
    if (!rename) {
      setLocal(getDataKeys(effectiveUserId).config, next);
      setConfig(next);
      return;
    }

    const recategorize = <T extends { category?: string }>(item: T): T =>
      item.category === rename.from ? { ...item, category: rename.to } : item;
    const nextInventory = validateInventory({
      ...inventory, spaces: inventory.spaces.map(recategorize),
      assets: inventory.assets.map(recategorize), cares: inventory.cares.map(recategorize),
    });
    const nextTasks = tasks.map(recategorize);
    const nextHistory = history.map(record => ({
      ...record,
      careContext: record.careContext && recategorize(record.careContext),
      linkedTarget: record.linkedTarget && recategorize(record.linkedTarget),
    }));
    const nextIntentions = intentions.map(intention => ({
      ...intention, items: intention.items.map(item => item.areaName === rename.from ? { ...item, areaName: rename.to } : item),
    }));
    const keys = getDataKeys(effectiveUserId);
    writeLocalBatch(effectiveUserId, {
      [keys.config]: next, [keys.inventory]: nextInventory, [keys.tasks]: nextTasks,
      [keys.history]: nextHistory, [keys.intentions]: nextIntentions,
    });
    setConfig(next);
    setInventory(nextInventory);
    setTasks(nextTasks);
    setHistory(nextHistory);
    setIntentions(nextIntentions);
  };

  const addTask = async (taskData: Omit<AppTask, 'id'>) => {
    const newId = `task_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    const newTask = { id: newId, ...taskData, userId: effectiveUserId } as AppTask;
    setTasks(prev => {
      const next = [...prev, newTask];
      setLocal(getDataKeys(effectiveUserId).tasks, next);
      return next;
    });
  };

  const duplicateTask = async (taskId: string) => {
    setTasks(previous => {
      const copies = duplicateTaskTree(taskId, previous, {
        now: new Date().toISOString(),
      }).map(task => ({ ...task, userId: effectiveUserId }));
      if (copies.length === 0) return previous;

      const next = [...previous, ...copies];
      setLocal(getDataKeys(effectiveUserId).tasks, next);
      return next;
    });
  };

  const pauseTask = async (taskId: string) => {
    const startedAt = new Date().toISOString();
    setTasks(previous => {
      const task = previous.find(candidate => candidate.id === taskId);
      if (!task) return previous;
      const updated = pauseTaskRecord(task, startedAt);
      if (updated === task) return previous;
      const next = previous.map(candidate => candidate.id === taskId
        ? { ...updated, updatedAt: startedAt }
        : candidate);
      setLocal(getDataKeys(effectiveUserId).tasks, next);
      return next;
    });
  };

  const resumeTask = async (taskId: string) => {
    const endedAt = new Date().toISOString();
    setTasks(previous => {
      const task = previous.find(candidate => candidate.id === taskId);
      if (!task) return previous;
      const updated = resumeTaskRecord(task, endedAt);
      if (updated === task) return previous;
      const next = previous.map(candidate => candidate.id === taskId
        ? { ...updated, updatedAt: endedAt }
        : candidate);
      setLocal(getDataKeys(effectiveUserId).tasks, next);
      return next;
    });
  };

  const updateTask = async (taskId: string, updates: Partial<AppTask>) => {
    setTasks(prev => {
      const next = prev.map(t => t.id === taskId ? { ...t, ...updates, updatedAt: new Date().toISOString() } : t);
      setLocal(getDataKeys(effectiveUserId).tasks, next);
      return next;
    });
  };

  const updateTasks = async (batchUpdates: { id: string; updates: Partial<AppTask> }[]) => {
    setTasks(prev => {
      const next = prev.map(t => {
        const found = batchUpdates.find(upd => upd.id === t.id);
        if (found) {
          return { ...t, ...found.updates, updatedAt: new Date().toISOString() };
        }
        return t;
      });
      setLocal(getDataKeys(effectiveUserId).tasks, next);
      return next;
    });
  };

  const attachLinkedTarget = (record: HistoryRecord): HistoryRecord => {
    if (!record.isCompletion || record.linkedTarget) return record;
    const task = tasks.find(item => item.id === record.taskId && item.type === 'Tarea');
    const asset = inventory.assets.find(item => item.id === task?.linkedAssetId);
    const space = inventory.spaces.find(item => item.id === (asset?.spaceId ?? task?.linkedSpaceId));
    const place = asset ?? space;
    if (!place || !task) return record;
    const spaceIds = new Set<string>();
    let parent = space;
    while (parent && !spaceIds.has(parent.id)) {
      spaceIds.add(parent.id);
      parent = inventory.spaces.find(item => item.id === parent?.parentSpaceId);
    }
    return {
      ...record, taskSnapshotText: record.taskSnapshotText ?? task.text,
      linkedTarget: { category: place.category, label: place.name, assetId: asset?.id, spaceIds: [...spaceIds] },
    };
  };

  const completeCare = (record: Omit<HistoryRecord, 'id'>) => {
    const current = getLocal(getDataKeys(effectiveUserId).inventory, inventory);
    const next = closeCareRecord(current, { ...record, id: crypto.randomUUID(), userId: effectiveUserId });
    const nextHistory = [...history, next.record];
    const keys = getDataKeys(effectiveUserId);
    writeLocalBatch(effectiveUserId, { [keys.inventory]: next.inventory, [keys.history]: nextHistory });
    setInventory(next.inventory);
    setHistory(nextHistory);
  };

  const addHistory = async (recordData: Omit<HistoryRecord, 'id'>) => {
    const newId = `hist_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    const newRec = attachHistoryContext(
      { id: newId, ...recordData, userId: effectiveUserId } as HistoryRecord,
      tasks,
    );
    setHistory(prev => {
      const next = [...prev, attachLinkedTarget(newRec)];
      setLocal(getDataKeys(effectiveUserId).history, next);
      return next;
    });
  };

  const addHistoryRecords = async (recordsData: Omit<HistoryRecord, 'id'>[]) => {
    const newRecs = recordsData.map(r => attachHistoryContext({
      id: `hist_${Date.now()}_${Math.random().toString(36).substring(2, 9)}_${Math.floor(Math.random() * 1000)}`,
      ...r,
      userId: effectiveUserId
    } as HistoryRecord, tasks));
    setHistory(prev => {
      const next = [...prev, ...newRecs.map(attachLinkedTarget)];
      setLocal(getDataKeys(effectiveUserId).history, next);
      return next;
    });
  };

  const addProgressSnapshots = async (snapshotData: Omit<ProgressSnapshot, 'id'>[]) => {
    const timestamp = Date.now();
    const snapshots = snapshotData.map((snapshot, index) => ({
      id: `progress_${timestamp}_${index}_${Math.random().toString(36).substring(2, 9)}`,
      ...snapshot,
      userId: effectiveUserId
    } as ProgressSnapshot));
    setProgressSnapshots(prev => {
      const next = [...prev, ...snapshots];
      setLocal(getDataKeys(effectiveUserId).progressSnapshots, next);
      return next;
    });
  };

  const deleteTask = async (taskId: string) => {

    // Preserve task text in history records before deleting
    const taskToDelete = tasks.find(t => t.id === taskId);
    if (taskToDelete) {
      setHistory(prev => {
        const next = preserveHistoryBeforeTaskDeletion(prev, taskToDelete, tasks);
        const changed = next.some((record, index) => record !== prev[index]);
        if (changed) {
          setLocal(getDataKeys(effectiveUserId).history, next);
        }
        return changed ? next : prev;
      });
    }

    setTasks(prev => {
      const next = prev.filter(t => t.id !== taskId);
      setLocal(getDataKeys(effectiveUserId).tasks, next);
      return next;
    });
  };

  const updateHistory = async (historyId: string, updates: Partial<HistoryRecord>) => {
    const original = history.find(record => record.id === historyId);
    if (!original) return;

    const originalTask = tasks.find(task => task.id === original.taskId);
    const merged = attachHistoryContext(applyRecurringHistoryContext({
      ...original,
      ...updates,
      updatedAt: new Date().toISOString(),
    }, originalTask, tasks), tasks);

    const nextHistory = history.map(record => record.id === historyId ? merged : record);
    setHistory(nextHistory);
    setLocal(getDataKeys(effectiveUserId).history, nextHistory);

    setProgressSnapshots(previous => {
      const next = reconcileSnapshotsAfterHistoryEdit(previous, tasks, nextHistory, original, merged);
      setLocal(getDataKeys(effectiveUserId).progressSnapshots, next);
      return next;
    });
  };

  const deleteHistory = async (historyId: string) => {
    const recordToDelete = history.find(h => h.id === historyId);
    const nextHistory = history.filter(h => h.id !== historyId);
    setHistory(nextHistory);
    setLocal(getDataKeys(effectiveUserId).history, nextHistory);

    if (recordToDelete && recordToDelete.isCompletion) {
      setProgressSnapshots(previous => {
        const next = reconcileSnapshotsAfterHistoryDelete(previous, tasks, nextHistory, recordToDelete);
        setLocal(getDataKeys(effectiveUserId).progressSnapshots, next);
        return next;
      });

      const targetTask = tasks.find(t => t.id === recordToDelete.taskId);
      if (targetTask && (targetTask.type === 'Hábito' || targetTask.type === 'Rutina' || targetTask.type === 'Tarea' || targetTask.type === 'Proyecto')) {
        const remainingCompletions = nextHistory.filter(r => r.taskId === targetTask.id && r.isCompletion);
        const sorted = [...remainingCompletions].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
        const previousExecution = sorted[0]?.date || '';
        if (targetTask.lastExecutedAt !== previousExecution) {
          setTasks(prev => {
            const nextTasks = prev.map(t => t.id === targetTask.id ? { ...t, lastExecutedAt: previousExecution } : t);
            setLocal(getDataKeys(effectiveUserId).tasks, nextTasks);
            return nextTasks;
          });
        }
      }
    }
  };

  const updateInventory = (next: CareInventory) => {
    localStorage.setItem(getDataKeys(effectiveUserId).inventory, JSON.stringify(validateInventory(next)));
    setInventory(next);
  };

  const updateCare = (id: string, patch: Partial<Pick<CareItem, 'notes' | 'checklist' | 'quickTrack'>>) => {
    const current = getLocal(getDataKeys(effectiveUserId).inventory, inventory);
    if (!current.cares.some(care => care.id === id)) return;
    const updatedAt = new Date().toISOString();
    updateInventory({
      ...current,
      cares: current.cares.map(care => care.id === id ? { ...care, ...patch, updatedAt } : care),
    });
  };

  const importLocalData = (importedTasks: AppTask[], importedHistory: HistoryRecord[], importedConfig: Config, importedIntentions?: Intention[], importedSnapshots?: ProgressSnapshot[], importedInventory?: Record<string, unknown>) => {
    const keys = getDataKeys(effectiveUserId);
    const nextInventory = validateInventory(readInventory(importedInventory ?? {}));
    const nextHistory = importedHistory.map(record => attachHistoryContext(record, importedTasks));
    const nextIntentions = importedIntentions ?? [];
    const nextSnapshots = importedSnapshots ?? [];
    writeLocalBatch(effectiveUserId, {
      [keys.inventory]: nextInventory, [keys.tasks]: importedTasks, [keys.history]: nextHistory,
      [keys.config]: importedConfig, [keys.intentions]: nextIntentions, [keys.progressSnapshots]: nextSnapshots,
    });
    setInventory(nextInventory);
    setTasks(importedTasks);
    setHistory(nextHistory);
    setConfig(importedConfig);
    setIntentions(nextIntentions);
    setProgressSnapshots(nextSnapshots);
  };

  const mergeLocalData = (importedTasks: AppTask[], importedHistory: HistoryRecord[], importedConfig: Partial<Config> | null, importedIntentions?: Intention[], importedSnapshots?: ProgressSnapshot[], importedInventory?: Record<string, unknown>) => {
    const keys = getDataKeys(effectiveUserId);
    function mergeById<T extends { id: string }>(current: T[], incoming: T[]): T[] {
      const entries = new Map(current.map(item => [item.id, item]));
      incoming.forEach(item => entries.set(item.id, { ...entries.get(item.id), ...item }));
      return [...entries.values()];
    }
    const nextInventory = validateInventory(mergeInventory(inventory, importedInventory ?? {}));
    const nextTasks = mergeById(tasks, importedTasks);
    const nextHistory = mergeById(history, importedHistory.map(record => attachHistoryContext(record, nextTasks)));
    const nextIntentions = mergeById(intentions, importedIntentions ?? []);
    const nextSnapshots = mergeById(progressSnapshots, importedSnapshots ?? []);
    const nextConfig = config && importedConfig ? {
      ...config,
      areas: { ...config.areas, ...importedConfig.areas },
      cycleConfig: { ...config.cycleConfig, ...importedConfig.cycleConfig },
    } : config;
    writeLocalBatch(effectiveUserId, {
      [keys.inventory]: nextInventory, [keys.tasks]: nextTasks, [keys.history]: nextHistory,
      [keys.config]: nextConfig, [keys.intentions]: nextIntentions, [keys.progressSnapshots]: nextSnapshots,
    });
    setInventory(nextInventory);
    setTasks(nextTasks);
    setHistory(nextHistory);
    setConfig(nextConfig);
    setIntentions(nextIntentions);
    setProgressSnapshots(nextSnapshots);
  };

  const clearPartialData = (type: 'ciclos' | 'habitos' | 'tareas' | 'intenciones') => {
    const keys = getDataKeys(effectiveUserId);

    if (type === 'ciclos') {
      setConfig(prev => {
        if (!prev) return prev;
        const next = { ...prev };
        next.cycleConfig = {
          ...next.cycleConfig,
          flowLogs: {}
        };
        setLocal(keys.config, next);
        return next;
      });
    } else if (type === 'habitos') {
      const tasksToDeleteIds = tasks
        .filter(t => t.type === 'Hábito' || t.type === 'Rutina')
        .map(t => t.id);
      setTasks(prev => {
        const next = prev.filter(t => t.type !== 'Hábito' && t.type !== 'Rutina');
        setLocal(keys.tasks, next);
        return next;
      });
      // We could also clear related history, but for simplicity we'll just clear the tasks. 
      // If we want to clear history too:
      setHistory(prev => {
        // Only keep history for tasks that are NOT habits/routines. Wait, we need the tasks list.
        // It's safer to just let history be orphaned, or we can filter it based on current tasks.
        // Let's filter it by finding tasks to delete first.
        const tasksToDeleteIds = tasks.filter(t => t.type === 'Hábito' || t.type === 'Rutina').map(t => t.id);
        const next = prev.filter(h => !tasksToDeleteIds.includes(h.taskId));
        setLocal(keys.history, next);
        return next;
      });
      setProgressSnapshots(prev => {
        const next = prev.filter(snapshot => !tasksToDeleteIds.includes(snapshot.taskId));
        setLocal(keys.progressSnapshots, next);
        return next;
      });
    } else if (type === 'tareas') {
      setTasks(prev => {
        const next = prev.filter(t => t.type !== 'Tarea' && t.type !== 'Proyecto' && t.type !== 'Pulso');
        setLocal(keys.tasks, next);
        return next;
      });
      setHistory(prev => {
        const tasksToDeleteIds = tasks.filter(t => t.type === 'Tarea' || t.type === 'Proyecto' || t.type === 'Pulso').map(t => t.id);
        const next = prev.filter(h => !tasksToDeleteIds.includes(h.taskId));
        setLocal(keys.history, next);
        return next;
      });
      setConfig(prev => {
        if (!prev) return prev;
        const next = { ...prev };
        const usedAreas = new Set([...inventory.spaces, ...inventory.assets].map(item => item.category));
        next.areas = Object.fromEntries(Object.entries(prev.areas).filter(([area]) => usedAreas.has(area)));
        setLocal(keys.config, next);
        return next;
      });
    } else if (type === 'intenciones') {
      setIntentions([]);
      setLocal(keys.intentions, []);
    }
  };

  const addIntention = async (intentionData: Omit<Intention, 'id'>) => {
    const newId = `int_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    const updatedLinkedItems = intentionData.linkedItems?.map(link => ({
      ...link,
      childIntentionId: newId
    }));
    const newIntention = {
      id: newId,
      ...intentionData,
      linkedItems: updatedLinkedItems,
      userId: effectiveUserId
    } as Intention;
    setIntentions(prev => {
      const next = [...prev, newIntention];
      setLocal(getDataKeys(effectiveUserId).intentions, next);
      return next;
    });
  };

  const updateIntention = async (intentionId: string, updates: Partial<Intention>) => {
    setIntentions(prev => {
      const next = prev.map(i => i.id === intentionId ? { ...i, ...updates, updatedAt: new Date().toISOString() } : i);
      setLocal(getDataKeys(effectiveUserId).intentions, next);
      return next;
    });
  };

  const deleteIntention = async (intentionId: string) => {
    if (!window.confirm("¿Estás seguro de eliminar este elemento? Perderás el vínculo con su historial pasado.")) {
      return;
    }
    
    setIntentions(prev => {
      const next = prev.filter(i => i.id !== intentionId);
      setLocal(getDataKeys(effectiveUserId).intentions, next);
      return next;
    });
  };

  return { inventory, updateInventory, updateCare, completeCare, config, tasks, history, progressSnapshots, intentions, loading, addTask, duplicateTask, pauseTask, resumeTask, updateTask, updateTasks, addHistory, addHistoryRecords, addProgressSnapshots, deleteTask, updateConfig, updateHistory, deleteHistory, importLocalData, mergeLocalData, clearPartialData, addIntention, updateIntention, deleteIntention };
}
