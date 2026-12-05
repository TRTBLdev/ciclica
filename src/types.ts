export interface AreaConfig {
  color: string;
  categories?: string[];
}

export type CycleTrackingType = 'menstrual' | 'lunar' | 'weekly' | 'none';
export type BiologicalPhase = 'dinamica' | 'expresiva' | 'creativa' | 'reflexiva';

export interface UserCycleConfig {
  trackingType: CycleTrackingType;
  lastCycleStartDate?: string; // ISO Date "YYYY-MM-DD"
  cycleLengthDays?: number;    // Por defecto 28
  periodLengthDays?: number;   // Por defecto 5 (duración promedio del sangrado)
  currentManualPhase?: BiologicalPhase; // Para modo manual
  flowLogs?: Record<string, number>; // YYYY-MM-DD -> intensidad (0-3)
  menstruates?: boolean;
  enableLunarMirror?: boolean;
}

export interface QuarterRange {
  start: string; // "MM-DD"
  end: string;   // "MM-DD"
}

export interface QuarterConfig {
  type: 'calendar' | 'personal';
  q1?: QuarterRange;
  q2?: QuarterRange;
  q3?: QuarterRange;
  q4?: QuarterRange;
}

export interface Config {
  id?: string;
  userId: string;
  theme: 'muji' | 'kyoto-dusk';
  cycleConfig: UserCycleConfig;
  areas: Record<string, string | AreaConfig>;
  separators: Separator[];
  quarterConfig?: QuarterConfig;
  createdAt: string;
  updatedAt?: string;
}

export type MomentKind = 'time' | 'trigger';

export interface Separator {
  id?: string;
  hora: string;
  text: string;
  detalle: string;
  color?: string;
  kind?: MomentKind;
  /** ISO weekdays: 1 = lunes, 7 = domingo. Undefined means every day. */
  weekdays?: number[];
}

export type TaskType = 'Hábito' | 'Pulso' | 'Proyecto' | 'Tarea' | 'Rutina';
export type RecurrenceUnit = 'días' | 'semanas' | 'meses';
export type AppearanceMode = 'persistent' | 'interval' | 'weekdays' | 'quota' | 'once';
export type QuotaPeriodUnit = 'semanas' | 'meses';

export interface ChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

export interface PauseInterval {
  startedAt: string;
  endedAt?: string;
}

export interface AppTask {
  linkedSpaceId?: string;
  linkedAssetId?: string;
  id: string; // Document ID
  userId: string;
  text: string;
  category?: string; // BODY, MIND, FINANCE, HOME
  subCategory?: string;
  completed?: boolean;
  view?: string;
  hora?: string;
  type: TaskType;
  priority?: string; // @deprecated - Kept for compatibility with existing data; temporal indicators are derived from history.
  parentId?: string;
  dependencyId?: string;
  /** @deprecated Legacy scheduling field. Migrated to fechaAparicion/fechaLimite. */
  fechaPlanificada?: string;
  /** Calendar date (YYYY-MM-DD) on which this item starts/next appears in Hoy. */
  fechaAparicion?: string;
  /** Optional completion deadline (YYYY-MM-DD); it never controls placement in Hoy. */
  fechaLimite?: string;
  /** @deprecated Operational start is derived from the first history record. */
  fechaInicio?: string;
  appearanceMode?: AppearanceMode;
  appearanceFrequency?: number;
  appearanceFrequencyUnit?: RecurrenceUnit;
  frecuencia?: number; // Ej. 3
  frecuenciaUnidad?: RecurrenceUnit;
  /** Stable date used to avoid calendar drift in recurring tasks. */
  recurrenceAnchorDate?: string;
  /** Routine-only progress cycle. Missing values mean the legacy routine still needs configuration. */
  routineCycleFrequency?: number;
  routineCycleUnit?: RecurrenceUnit;
  routineCycleAnchorDate?: string;
  /** ISO weekdays used by weekly routine appearances. */
  appearanceWeekdays?: number[];
  /** Flexible target for a standalone habit inside quotaPeriodUnit. */
  quotaTarget?: number;
  quotaPeriodUnit?: QuotaPeriodUnit;
  /** Direct execution target inherited from the parent routine progress cycle. */
  objetivoPorCiclo?: number;
  duracion?: number; // Estimación en horas (Energía Ejecutiva)
  objetivo?: number;
  polaridad?: 'Reforzar' | 'Abandonar';
  currentCount?: number; // Valor acumulado hoy (ej. 3)
  targetCount?: number; // Meta diaria cuantitativa (ej. 8)
  unitLabel?: string; // Ej. "vasos", "veces", "pastillas"
  lastExecutedAt?: string; // Último check real
  order?: number; // Posición de ordenación para subtareas/hábitos
  allocationType?: 'fixed' | 'growth' | 'mixed';
  completionMode?: 'auto' | 'manual';
  notes?: string;
  checklist?: ChecklistItem[];
  /** Historical intervals during which this item was paused. An open interval means currently paused. */
  pauseIntervals?: PauseInterval[];
  /** Routine-cycle key owning the current child-habit checklist state. */
  checklistCycleStart?: string;
  /** Explicit Momento/anchor ID inside HoyView. */
  momentId?: string;
  /** Optional override for ideal spacing (in cycle opportunities) between quota habit executions. */
  idealSpacingDays?: number;
  /** Pin this item in Omnibar quick-track launcher for spontaneous timing. */
  quickTrack?: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface HistoryContextSnapshot {
  id: string;
  type: 'Proyecto' | 'Rutina';
  text: string;
}

export interface HistoryRecord {
  careContext?: PlaceSnapshot;
  linkedTarget?: PlaceSnapshot;
  id: string;
  userId: string;
  taskId: string;
  date: string;
  duration?: number;
  createdAt: string;
  startTime?: string;
  endTime?: string;
  isCompletion?: boolean;
  /** Checklist completion captured when an occurrence was explicitly closed. */
  completionPercent?: number;
  taskSnapshotText?: string;
  /** Project or routine owning the recorded item when the activity occurred. */
  context?: HistoryContextSnapshot;
  /** Context for a child-habit completion inside a routine appearance/cycle. */
  routineId?: string;
  routineCycleStart?: string;
  routineAppearanceDate?: string;
  /** Explicit confirmation that an abandoning pulse had no occurrences that day. */
  pulseOutcome?: 'safe-day';
}

export type ProgressSnapshotKind = 'routine-appearance' | 'routine-cycle' | 'habit-period';
export type RecurringResultStatus = 'complete' | 'partial' | 'missed';
export type RecurringResolutionSource = 'manual' | 'period-end' | 'cycle-close';

export interface ProgressSnapshot {
  id: string;
  userId: string;
  kind: ProgressSnapshotKind;
  taskId: string;
  taskSnapshotText?: string;
  periodStart: string; // YYYY-MM-DD
  periodEnd: string;   // YYYY-MM-DD
  targetPercent?: number;
  progressPercent: number;
  wasCompleted?: boolean;
  /** Local date on which the recurring period was closed or expired. */
  resolvedAt?: string;
  /** Final outcome. Legacy snapshots derive it from progressPercent/wasCompleted. */
  resultStatus?: RecurringResultStatus;
  /** Whether the result came from an explicit action or period rollover. */
  resolutionSource?: RecurringResolutionSource;
  createdAt: string;
}

// --- Intention System (Fase 3) ---

export type IntentionScale = 'phase' | 'cycle' | 'quarter' | 'year';

export interface IntentionItem {
  id: string;                    // 'ii_{timestamp}_{random7}'
  targetType: 'hours' | 'consistency' | 'completion' | 'counter' | 'executions';
  careTarget?: CareTarget;
  // Vinculación (4 niveles, en cascada):
  areaName?: string;             // Nivel 1: área completa (ej. 'BODY')
  subCategory?: string;          // Nivel 2: subcategoría (ej. 'EJERCICIO') — requiere areaName
  projectId?: string;            // Nivel 3: proyecto específico
  taskId?: string;               // Nivel 4: tarea/hábito/rutina/pulso específico
  // Para 'hours':
  targetHours?: number;          // Horas target para el período completo
  hoursPacing?: 'weekly' | 'total'; // Ritmo semanal o total
  weeklyHours?: number;          // Horas semanales objetivo
  // Para 'consistency':
  targetDays?: number;           // Días target en el período completo (ej. 90)
  targetPercent?: number;        // Porcentaje target de consistencia (ej. 80 para >=80%)
  weeklyTarget?: number;         // Días objetivo por semana para evaluar riesgo semanal
  // Para 'counter' (libros, páginas, módulos):
  counterName?: string;          // Nombre descriptivo (ej. "Leer 'El infinito en un junco'")
  currentCount?: number;         // Avance actual acumulado (ej. 120)
  targetCount?: number;          // Meta cuantitativa total (ej. 500)
  unitLabel?: string;            // Unidad (ej. "páginas", "capítulos", "módulos")
  // 'completion' no necesita campos extra — se lee completed del task/proyecto o progreso de subtareas
}

export interface CounterProgressEntry {
  id: string;
  date: string;
  delta: number;
  createdAt: string;
}

export interface IntentionItem {
  /** Dated increments used to calculate daily and weekly counter progress. */
  counterEntries?: CounterProgressEntry[];
}

export interface LinkedItem {
  parentItemId: string;     // ID del item en la escala mayor (padre)
  childIntentionId: string; // ID de la intención de escala menor (hijo)
  childItemId: string;      // ID del item en la escala menor (hijo)
}

export interface Intention {
  id: string;                    // 'int_{timestamp}_{random7}'
  userId: string;
  scale: IntentionScale;
  periodStart: string;           // ISO Date 'YYYY-MM-DD'
  periodEnd: string;             // ISO Date 'YYYY-MM-DD'
  theme?: string;                // Norte narrativo (opcional, todas las escalas)
  items: IntentionItem[];
  linkedItems?: LinkedItem[];    // Vinculaciones con la escala padre
  createdAt: string;             // ISO DateTime
  updatedAt?: string;            // ISO DateTime
}
export interface PlaceSnapshot {
  category: string;
  spaceIds: string[];
  assetId?: string;
  label: string;
}

export interface PlaceLog {
  id: string;
  date: string;
  text: string;
  type: 'mantenimiento' | 'incidencia' | 'observacion' | 'tarea_completada';
  sourceHistoryId?: string;
}

interface PlaceEntity {
  id: string;
  userId: string;
  category: string;
  createdAt: string;
  updatedAt?: string;
  notes?: string;
}

export interface Space extends PlaceEntity {
  name: string;
  parentSpaceId?: string;
  paused?: boolean;
  order?: number;
  logs: PlaceLog[];
}

export interface Asset extends PlaceEntity {
  name: string;
  spaceId?: string;
  kind: 'equipo' | 'superficie' | 'sistema' | 'objeto';
  status: 'activo' | 'en_observacion' | 'pausado' | 'retirado';
  supplies?: string;
  logs: PlaceLog[];
}

export interface CareItem extends PlaceEntity {
  hora?: string;
  momentId?: string;
  quickTrack?: boolean;
  checklist?: ChecklistItem[];
  text: string;
  spaceId?: string;
  assetId?: string;
  intervalValue: number;
  intervalUnit: RecurrenceUnit;
  estimatedMinutes?: number;
  lastExecutedAt?: string;
  paused?: boolean;
  pauseIntervals?: PauseInterval[];
}

export interface CareBlock {
  id: string;
  userId: string;
  name: string;
  date: string;
  weekly?: boolean;
  time?: string;
  momentId?: string;
  durationMinutes: number;
  spaceId?: string;
  careId?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface CareInventory {
  spaces: Space[];
  assets: Asset[];
  cares: CareItem[];
  careBlocks: CareBlock[];
}

export type CareTarget = { kind: 'space' | 'asset' | 'care'; id: string; label: string };
