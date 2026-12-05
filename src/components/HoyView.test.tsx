// @vitest-environment happy-dom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { URL as FileURL } from 'node:url';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import HoyView from './HoyView';
import { createDefaultConfig } from '../data/defaults';
import { AppTask, CareItem, Config, HistoryRecord } from '../types';
import { formatDateOnly } from '../domain/recurrenceProgress';

describe('HoyView', () => {
  it('identifica y etiqueta el selector manual de fase', () => {
    const markup = renderToStaticMarkup(
      <HoyView
        config={null}
        tasks={[]}
        history={[]}
        progressSnapshots={[]}
        onToggleTask={vi.fn()}
        onAddEvent={vi.fn()}
        onDeleteTask={vi.fn()}
        onUpdateTask={vi.fn()}
        onTogglePulseSafeDay={vi.fn()}
        onAddTask={vi.fn()}
      />,
    );

    expect(markup).toContain(
      '<label for="manual-cycle-phase" class="sr-only">Ajustar fase actual manualmente</label>',
    );
    expect(markup).toMatch(
      /<button[^>]*id="manual-cycle-phase"[^>]*data-name="manualCyclePhase"[^>]*role="combobox"[^>]*title="Ajustar fase actual manualmente"/,
    );
  });

  it('agrupa por Momentos, distingue hábitos opcionales sin tachar, fusiona Hecho hoy y enlaza al Backlog', () => {
    const today = formatDateOnly(new Date());
    const config: Config = {
      userId: 'local_user',
      theme: 'muji',
      cycleConfig: { trackingType: 'none' },
      areas: { BODY: { color: 'teal', categories: ['NUTRICIÓN'] } },
      separators: [
        { id: 'mom_wake', hora: '07:30', text: 'Al despertar', detalle: 'Inicio suave', kind: 'trigger', color: 'cyan' },
        { id: 'mom_night', hora: '20:30', text: 'Cierre', detalle: '', kind: 'time', color: 'purple' },
      ],
      createdAt: '2026-01-01T00:00:00.000Z',
    };

    // Quota habit: 2 per week, already done earlier this cycle (1 day ago) -> optional today!
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayKey = formatDateOnly(yesterday);
    const cycleStart = (() => {
      const d = new Date();
      const day = d.getDay();
      d.setDate(d.getDate() - (day === 0 ? 6 : day - 1));
      return formatDateOnly(d);
    })();

    const routine: AppTask = {
      id: 'rut_1',
      userId: 'local_user',
      text: 'Rutina Mañana',
      type: 'Rutina',
      hora: '06:30', // Earlier than first moment -> falls into 'Al despertar'
      appearanceMode: 'interval',
      appearanceFrequency: 1,
      appearanceFrequencyUnit: 'días',
      fechaAparicion: cycleStart,
      routineCycleFrequency: 1,
      routineCycleUnit: 'semanas',
      createdAt: '2026-10-01T08:00:00.000Z',
    };
    const dueChild: AppTask = {
      id: 'hab_due',
      userId: 'local_user',
      text: 'Té tibio',
      type: 'Hábito',
      parentId: routine.id,
      objetivoPorCiclo: 7,
      createdAt: '2026-10-01T08:00:00.000Z',
    };
    const standaloneOptional: AppTask = {
      id: 'hab_opt',
      userId: 'local_user',
      text: 'Mascarilla capilar',
      type: 'Hábito',
      momentId: 'mom_wake',
      appearanceMode: 'quota',
      quotaTarget: 2,
      quotaPeriodUnit: 'semanas',
      idealSpacingDays: 5,
      fechaAparicion: cycleStart,
      createdAt: '2026-10-01T08:00:00.000Z',
    };
    const flexibleTask: AppTask = {
      id: 'task_flex',
      userId: 'local_user',
      text: 'Ordenar escritorio',
      type: 'Tarea',
      appearanceMode: 'persistent',
      fechaAparicion: today,
      createdAt: '2026-10-01T08:00:00.000Z',
    };
    const backlogTask: AppTask = {
      id: 'task_backlog',
      userId: 'local_user',
      text: 'Leer archivo antiguo',
      type: 'Tarea',
      createdAt: '2026-10-01T08:00:00.000Z',
    };
    const nextWeekDate = (() => {
      const d = new Date();
      d.setDate(d.getDate() + 7);
      return formatDateOnly(d);
    })();
    const futureTask: AppTask = {
      id: 'task_future',
      userId: 'local_user',
      text: 'Planear próxima semana',
      type: 'Tarea',
      appearanceMode: 'once',
      fechaAparicion: nextWeekDate,
      createdAt: '2026-10-01T08:00:00.000Z',
    };

    const history: HistoryRecord[] = [
      {
        id: 'hist_prev',
        userId: 'local_user',
        taskId: standaloneOptional.id,
        date: `${yesterdayKey}T10:00:00`,
        isCompletion: true,
        createdAt: `${yesterdayKey}T10:00:00`,
      },
      {
        id: 'hist_today',
        userId: 'local_user',
        taskId: flexibleTask.id,
        date: `${today}T09:15:00`,
        duration: 0.5,
        isCompletion: false,
        createdAt: `${today}T09:15:00`,
      },
    ];

    const markup = renderToStaticMarkup(
      <HoyView
        config={config}
        tasks={[routine, dueChild, standaloneOptional, flexibleTask, backlogTask, futureTask]}
        history={history}
        progressSnapshots={[]}
        onToggleTask={vi.fn()}
        onAddEvent={vi.fn()}
        onDeleteTask={vi.fn()}
        onUpdateTask={vi.fn()}
        onTogglePulseSafeDay={vi.fn()}
        onAddTask={vi.fn()}
      />,
    );

    expect(markup).toContain('Timeline');
    expect(markup).toContain('Al despertar');
    expect(markup).toContain('Gatillo · 07:30');
    expect(markup).toContain('Rutina Mañana');
    expect(markup).toContain('Mascarilla capilar');
    expect(markup).toContain('Opcional');
    expect(markup).toContain('Flexible');
    expect(markup).toContain('Ordenar escritorio');
    expect(markup).toContain('Logs');
    expect(markup).toContain('Backlog (1) → Agenda');
    expect(markup).not.toContain('min libres');
    expect(markup).not.toContain('Leer archivo antiguo');
    expect(markup).not.toContain('Planear próxima semana');
  });
});

describe('PWA metadata', () => {
  it('mantiene las capacidades web estándar y de Apple', () => {
    const html = readFileSync(new FileURL('../../index.html', import.meta.url), 'utf8');

    expect(html).toContain('<meta name="mobile-web-app-capable" content="yes" />');
    expect(html).toContain('<meta name="apple-mobile-web-app-capable" content="yes" />');
  });
});

it('muestra en Hoy los cuidados que vencen hoy y usa el Momento válido o su hora', () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 4, 9));
  const base = { userId: 'u', category: 'HOME', createdAt: '2026-12-01' };
  const care = { ...base, id: 'a', text: 'Ventilar la sala', spaceId: 'room',
    intervalValue: 1, intervalUnit: 'días' as const,
    lastExecutedAt: new Date(2026, 11, 3, 22).toISOString(), hora: '14:30' };
  const config = { ...createDefaultConfig('u'), separators: [
    { id: 'afternoon', text: 'Tarde habitual', detalle: '', hora: '13:00' },
    { id: 'evening', text: 'Noche habitual', detalle: '', hora: '19:00' },
    { id: 'weekend', text: 'Fin de semana', detalle: '', hora: '10:00', weekdays: [6, 7] },
  ] };
  const inventory = { spaces: [{ ...base, id: 'room', name: 'Casa', logs: [] },
    { ...base, id: 'paused', name: 'Patio', paused: true, logs: [] }],
    assets: [], careBlocks: [], cares: [
      care,
      { ...care, id: 'b', text: 'Revisar filtros', momentId: 'evening' },
      { ...care, id: 'c', text: 'Solo fines de semana', momentId: 'weekend', hora: undefined },
      { ...care, id: 'd', text: 'Sin programación', hora: undefined },
      { ...care, id: 'e', text: 'Pausa heredada', spaceId: 'paused' },
      { ...care, id: 'f', text: 'Pausa propia', paused: true },
      { ...care, id: 'g', text: 'Vence mañana', lastExecutedAt: new Date(2026, 11, 4, 8).toISOString() },
    ] };
  const render = (separators = config.separators, cares = inventory.cares) => renderToStaticMarkup(
    <HoyView config={{ ...config, separators }} tasks={[]} history={[]} progressSnapshots={[]}
      careInventory={{ ...inventory, cares }} onToggleTask={vi.fn()} onAddEvent={vi.fn()} onDeleteTask={vi.fn()}
      onUpdateTask={vi.fn()} onTogglePulseSafeDay={vi.fn()} onAddTask={vi.fn()} />
  );
  try {
    const markup = render();
    expect(markup).toMatch(/Tarde habitual[\s\S]*Ventilar la sala[\s\S]*14:30<\/time>.*Vence hoy[\s\S]*Noche habitual/);
    expect(markup).not.toMatch(/Solo fines de semana|Sin programación|Pausa heredada|Pausa propia|Vence mañana|Revisar filtros/);
    expect(render(config.separators, [inventory.cares[1]])).toMatch(/Noche habitual[\s\S]*Revisar filtros/);
    expect(render([], [care])).toMatch(/14:30[\s\S]*Ventilar la sala/);
  } finally {
    vi.useRealTimers();
  }
});

it('intercala los cuidados por hora y permite marcar sus pasos desde el Momento', () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 4, 20, 30));
  const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
  const previous = environment.IS_REACT_ACT_ENVIRONMENT;
  environment.IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.createElement('div');
  const root = createRoot(host);
  const base = { userId: 'u', category: 'HOME', createdAt: '2026-12-01', momentId: 'night' };
  const config = { ...createDefaultConfig('u'), separators: [
    { id: 'night', text: 'Cierre y Noche', detalle: '', hora: '20:30' },
  ] };
  const tasks: AppTask[] = [
    { ...base, id: 'floss', text: 'Floss', hora: '21:30', type: 'Tarea' },
    { ...base, id: 'read', text: 'Lectura', hora: '20:45', type: 'Tarea' },
    { ...base, id: 'routine', text: 'Rutina Nocturna', hora: '20:30', type: 'Tarea' },
  ].map(task => ({ ...task, type: 'Tarea' as const, fechaAparicion: '2026-12-04' }));
  const checklist = [
    { id: 'sink', text: 'Limpiar el fregadero', done: false },
    { id: 'table', text: 'Limpiar la mesa', done: true },
  ];
  let cares: CareItem[] = [
    { ...base, id: 'reset', text: 'Mini-Reset', hora: '21:30', intervalValue: 1, intervalUnit: 'días' },
    { ...base, id: 'kitchen', text: 'Dejar cocina limpia', hora: '20:30', intervalValue: 1, intervalUnit: 'días',
      notes: 'Usar agua tibia', checklist },
    { ...base, id: 'untimed', text: 'Revisar filtros', intervalValue: 1, intervalUnit: 'días' },
  ];
  const startCare = vi.fn();
  const updateCare = vi.fn((id: string, patch: Pick<CareItem, 'checklist'>) => {
    cares = cares.map(care => care.id === id ? { ...care, ...patch } : care);
  });
  const render = (editable = true) => act(() => root.render(
    <HoyView config={config} tasks={tasks} history={[]} progressSnapshots={[]}
      careInventory={{ cares, spaces: [], assets: [], careBlocks: [] }} onStartCare={startCare}
      onUpdateCare={editable ? updateCare : undefined}
      onToggleTask={vi.fn()} onAddEvent={vi.fn()} onDeleteTask={vi.fn()} onUpdateTask={vi.fn()}
      onTogglePulseSafeDay={vi.fn()} onAddTask={vi.fn()} />
  ));
  const button = (label: string) => host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
  try {
    render();
    const group = [...host.querySelectorAll('section')].find(section =>
      section.querySelector(':scope > button')?.textContent?.includes('Cierre y Noche'));
    const rows = [...group!.querySelectorAll(':scope > div > ul > li')];
    expect(rows).toHaveLength(6);
    ['Rutina Nocturna', 'Dejar cocina limpia', 'Lectura', 'Floss', 'Mini-Reset', 'Revisar filtros']
      .forEach((title, index) => expect(rows[index].textContent).toContain(title));
    expect(rows[1].textContent).toMatch(/HOME.*20:30 · Necesita atención/);
    expect(button('Mostrar detalles de Mini-Reset')).toBeNull();
    const timer = button('Iniciar timer de Dejar cocina limpia')!;
    expect(timer.querySelector('svg')?.getAttribute('class')).toContain('text-[#b45f06]');
    act(() => timer.click());
    expect(startCare).toHaveBeenCalledWith('kitchen');

    expect(host.textContent).not.toContain('Usar agua tibia');
    const expand = button('Mostrar detalles de Dejar cocina limpia')!;
    expect(expand.getAttribute('aria-expanded')).toBe('false');
    act(() => expand.click());
    expect(host.textContent).toContain('Usar agua tibia');
    expect(button('Ocultar detalles de Dejar cocina limpia')?.getAttribute('aria-expanded')).toBe('true');
    for (const done of [true, false]) {
      act(() => button('Limpiar el fregadero')!.click());
      expect(updateCare).toHaveBeenLastCalledWith('kitchen', { checklist: [{ ...checklist[0], done }, checklist[1]] });
      render();
      expect(button('Limpiar el fregadero')?.getAttribute('aria-pressed')).toBe(String(done));
    }
    render(false);
    expect(button('Limpiar el fregadero')?.disabled).toBe(true);
    act(() => button('Ocultar detalles de Dejar cocina limpia')!.click());
    expect(button('Limpiar el fregadero')).toBeNull();
  } finally {
    act(() => root.unmount());
    environment.IS_REACT_ACT_ENVIRONMENT = previous;
    vi.useRealTimers();
  }
});

it('retira de los pendientes un cuidado que termina después de que Hoy se montó', () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 4, 9));
  const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
  const previous = environment.IS_REACT_ACT_ENVIRONMENT;
  environment.IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.createElement('div');
  const root = createRoot(host);
  const recordBase = { userId: 'u', category: 'HOME', createdAt: '2026-12-01' };
  const care = { ...recordBase, id: 'care', text: 'Ventilar', spaceId: 'room', hora: '14:30',
    intervalValue: 1, intervalUnit: 'días' as const };
  const render = (history: HistoryRecord[]) => act(() => root.render(
    <HoyView config={null} tasks={[]} history={history} progressSnapshots={[]}
      careInventory={{ cares: [care], spaces: [{ ...recordBase, id: 'room', name: 'Sala', logs: [] }], assets: [], careBlocks: [] }}
      onToggleTask={vi.fn()} onAddEvent={vi.fn()} onDeleteTask={vi.fn()} onUpdateTask={vi.fn()}
      onTogglePulseSafeDay={vi.fn()} onAddTask={vi.fn()} onCompleteCare={vi.fn()} />
  ));
  try {
    render([]);
    expect(host.querySelector('[aria-label="Completar Ventilar"]')).toBeTruthy();
    vi.setSystemTime(new Date(2026, 11, 4, 9, 0, 10));
    const date = new Date().toISOString();
    render([{ id: 'completion', userId: 'u', taskId: care.id, date, createdAt: date, isCompletion: true,
      taskSnapshotText: care.text, careContext: { label: 'Sala', category: 'HOME', spaceIds: ['room'] } }]);
    expect(host.querySelector('[aria-label="Completar Ventilar"]')).toBeNull();
    expect(host.textContent).toContain('Ventilar');
  } finally {
    act(() => root.unmount());
    environment.IS_REACT_ACT_ENVIRONMENT = previous;
    vi.useRealTimers();
  }
});
