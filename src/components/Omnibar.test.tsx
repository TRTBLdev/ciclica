// @vitest-environment happy-dom
import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Omnibar from './Omnibar';
import { AppTask, Config, HistoryRecord } from '../types';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement | null = null;
let root: Root | null = null;

function mountOmnibar(props: Partial<React.ComponentProps<typeof Omnibar>>) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => {
    root!.render(
      <Omnibar
        activeTimer={null}
        tasks={[]}
        history={[]}
        config={null}
        onPause={vi.fn()}
        onResume={vi.fn()}
        onStop={vi.fn()}
        onDiscard={vi.fn()}
        onStartTimer={vi.fn()}
        onToggleTask={vi.fn()}
        onUpdateStartTime={vi.fn()}
        onAddTask={vi.fn()}
        onUpdateTask={vi.fn()}
        onDeleteTask={vi.fn()}
        {...props}
      />,
    );
  });
  return host;
}

function getSearchInput(container: HTMLElement) {
  return container.querySelector<HTMLInputElement>('input[placeholder="Buscar ítem o escribir para crear..."]')!;
}

function typeSearch(container: HTMLElement, text: string) {
  const input = getSearchInput(container);
  act(() => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!;
    setter.call(input, text);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  return input;
}

function openCreateForm(container: HTMLElement) {
  act(() => container.querySelector<HTMLButtonElement>('button[title="Crear nueva tarea"]')!.click());
  return container.querySelector('form')!;
}

afterEach(() => {
  if (root) {
    act(() => {
      root!.unmount();
    });
    root = null;
  }
  if (host) {
    host.remove();
    host = null;
  }
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

describe('Omnibar quick launch alignment', () => {
  it('unifica cabeceras sin emoji, muestra CategoryBadge en Recientes y reserva ancho para alinear botones Play', () => {
    const config: Config = {
      userId: 'local_user',
      theme: 'muji',
      cycleConfig: { trackingType: 'none' },
      areas: { BODY: { color: 'teal', categories: ['NUTRICIÓN', 'HIGIENE'] } },
      separators: [],
      createdAt: '2026-01-01T00:00:00.000Z',
    };

    const quickHabit: AppTask = {
      id: 'quick_1',
      userId: 'local_user',
      text: 'Té y preparar desayuno',
      type: 'Hábito',
      category: 'BODY',
      subCategory: 'NUTRICIÓN',
      quickTrack: true,
      createdAt: '2026-10-01T08:00:00.000Z',
    };

    const recentHabit: AppTask = {
      id: 'recent_1',
      userId: 'local_user',
      text: 'Brush Teeth + Skincare PM',
      type: 'Hábito',
      category: 'BODY',
      subCategory: 'HIGIENE',
      createdAt: '2026-10-01T08:00:00.000Z',
    };

    const history: HistoryRecord[] = [
      {
        id: 'hist_1',
        userId: 'local_user',
        taskId: recentHabit.id,
        date: '2026-11-21T20:00:00.000Z',
        duration: 0.25,
        createdAt: '2026-11-21T20:00:00.000Z',
      },
    ];

    const markup = renderToStaticMarkup(
      <Omnibar
        activeTimer={null}
        tasks={[quickHabit, recentHabit]}
        history={history}
        config={config}
        onPause={vi.fn()}
        onResume={vi.fn()}
        onStop={vi.fn()}
        onDiscard={vi.fn()}
        onStartTimer={vi.fn()}
        onToggleTask={vi.fn()}
        onUpdateStartTime={vi.fn()}
        onAddTask={vi.fn()}
        onUpdateTask={vi.fn()}
        onDeleteTask={vi.fn()}
      />,
    );

    expect(markup).toContain('Acceso rápido');
    expect(markup).toContain('Recientes');
    expect(markup).not.toContain('⚡');
    expect(markup).toContain('<span class="truncate font-medium">Brush Teeth + Skincare PM</span>');
    expect(markup).toContain('HIGIENE');
    expect(markup).toContain('<span class="w-5 h-5 shrink-0" aria-hidden="true"></span>');
  });
});

describe('Omnibar createTask scroll, sticky footer, and Esc regression', () => {
  it('mantiene min-h-0 con scrollbar visible, footer sticky y Esc en dos pasos preservando el texto buscado', () => {
    const config: Config = {
      userId: 'local_user',
      theme: 'muji',
      cycleConfig: { trackingType: 'none' },
      areas: { HOME: { color: 'teal', categories: ['🧹 Planta Baja'] } },
      separators: [],
      createdAt: '2026-01-01T00:00:00.000Z',
    };

    const host = mountOmnibar({ config });
    typeSearch(host, 'Comprar maceta');
    const form = openCreateForm(host);
    expect(document.activeElement).toBe(form.querySelector('input'));

    const scrollContainer = host.querySelector('.min-h-0.overflow-y-auto') as HTMLElement | null;
    expect(scrollContainer).toBeTruthy();
    expect(scrollContainer?.className).not.toContain('no-scrollbar');

    const footer = host.querySelector('form footer') as HTMLElement | null;
    expect(footer).toBeTruthy();
    expect(footer?.className).toContain('sticky');
    expect(footer?.className).toContain('bottom-0');
    expect(footer?.className).toContain('bg-base/95');
    expect(footer?.className).toContain('backdrop-blur-sm');

    // Open a Select inside UniversalItemForm (Tipo)
    const tipoCombo = host.querySelector('button[role="combobox"][aria-label="Tipo de elemento"]') as HTMLButtonElement;
    expect(tipoCombo).toBeTruthy();
    act(() => {
      tipoCombo.click();
    });
    expect(document.querySelector('[data-ciclica-select-open="true"]')).toBeTruthy();

    // First Esc closes only the Select and stays in createTask
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    });
    expect(document.querySelector('[data-ciclica-select-open="true"]')).toBeNull();
    expect(host.textContent).toContain('Crear Ítem');

    // Second Esc returns to search mode preserving typed search text
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    });
    expect(host.textContent).not.toContain('Crear Ítem');
    const restoredSearch = host.querySelector('input[placeholder="Buscar ítem o escribir para crear..."]') as HTMLInputElement;
    expect(restoredSearch).toBeTruthy();
    expect(restoredSearch.value).toBe('Comprar maceta');
  });
});

describe('Omnibar createTask móvil', () => {
  it('ajusta el panel al viewport visual y limpia las suscripciones al cancelar', () => {
    const viewport = Object.assign(new EventTarget(), { height: 800, offsetTop: 0 });
    vi.stubGlobal('visualViewport', viewport);
    vi.stubGlobal('innerHeight', 800);
    const removeViewportListener = vi.spyOn(viewport, 'removeEventListener');
    const removeWindowListener = vi.spyOn(window, 'removeEventListener');

    try {
      const host = mountOmnibar({ isMobilePanel: true });
      const panel = host.firstElementChild as HTMLElement;
      typeSearch(host, 'Comprar maceta');
      openCreateForm(host);
      expect(panel.style.bottom).toBe('50px');
      expect(panel.style.maxHeight).toBe('680px');

      viewport.height = 400;
      viewport.dispatchEvent(new Event('resize'));
      expect(panel.style.bottom).toBe('400px');
      expect(panel.style.maxHeight).toBe('340px');

      viewport.offsetTop = 70;
      viewport.dispatchEvent(new Event('scroll'));
      expect(panel.style.bottom).toBe('330px');
      expect(panel.style.maxHeight).toBe('340px');

      Object.assign(viewport, { height: 800, offsetTop: 0 });
      viewport.dispatchEvent(new Event('resize'));
      expect(panel.style.bottom).toBe('50px');
      expect(panel.style.maxHeight).toBe('680px');

      act(() => host.querySelector<HTMLButtonElement>('form footer button[type="button"]')!.click());
      expect(getSearchInput(host).value).toBe('Comprar maceta');
      expect(panel.style.bottom).toBe('');
      expect(panel.style.maxHeight).toBe('');
      expect(removeViewportListener).toHaveBeenCalledWith('resize', expect.any(Function));
      expect(removeViewportListener).toHaveBeenCalledWith('scroll', expect.any(Function));
      expect(removeWindowListener).toHaveBeenCalledWith('resize', expect.any(Function));
    } finally {
      removeViewportListener.mockRestore();
      removeWindowListener.mockRestore();
    }
  });

  it('comparte el área de scroll con el temporizador y guarda una vez al pulsar Guardar', () => {
    vi.stubGlobal('visualViewport', undefined);
    const onAddTask = vi.fn();
    const startTime = '2026-01-01T00:00:00.000Z';
    const host = mountOmnibar({
      isMobilePanel: true,
      tasks: [{ id: 'tracked', userId: 'local_user', type: 'Tarea', text: 'Tarea en curso', createdAt: startTime }],
      activeTimer: { taskId: 'tracked', elapsedSeconds: 60, isRunning: false, startTime },
      onAddTask,
    });
    typeSearch(host, '  Comprar maceta  ');
    const form = openCreateForm(host);
    const name = form.querySelector<HTMLInputElement>('input[placeholder="Nombre del elemento..."]')!;
    expect(name.value).toBe('Comprar maceta');
    expect(document.activeElement).not.toBe(name);
    const scrollRegion = form.closest('.overflow-y-auto');
    expect(scrollRegion?.querySelector('[title="Descartar tiempo"]')).toBeTruthy();

    act(() => form.querySelector<HTMLButtonElement>('button[type="submit"]')!.click());
    expect(onAddTask).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ text: 'Comprar maceta', type: 'Tarea' }));
    expect(getSearchInput(host).value).toBe('');
  });

  it('conserva la creación rápida con Enter en el buscador', () => {
    const onAddTask = vi.fn();
    const host = mountOmnibar({ isMobilePanel: true, onAddTask });
    const input = typeSearch(host, 'Comprar maceta');
    act(() => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
    expect(onAddTask).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ text: 'Comprar maceta', type: 'Tarea', duracion: 0.5 }));
  });
});

it('permite buscar y fijar cuidados e inicia su timer desde el acceso rápido', () => {
  const care = { id: 'sink', userId: 'u', category: 'HOME', text: 'Limpiar fregadero', createdAt: '2026-12-01',
    spaceId: 'kitchen', intervalValue: 1, intervalUnit: 'días' as const, quickTrack: true };
  const inventory = { cares: [care, { ...care, id: 'dust', text: 'Quitar polvo', quickTrack: false }],
    spaces: [{ id: 'kitchen', userId: 'u', category: 'HOME', name: 'Cocina', createdAt: '2026-12-01', logs: [] }],
    assets: [], careBlocks: [] };
  const onStartCare = vi.fn();
  const onUpdateCare = vi.fn();
  const onAddTask = vi.fn();
  const onOpenCare = vi.fn();
  const container = mountOmnibar({ careInventory: inventory, onStartCare, onUpdateCare, onAddTask, onOpenCare });
  act(() => container.querySelector<HTMLButtonElement>('[aria-label="Iniciar timer de Limpiar fregadero"]')!.click());
  expect(onStartCare).toHaveBeenCalledWith('sink');
  const input = typeSearch(container, 'Quitar polvo');
  act(() => container.querySelector<HTMLButtonElement>('[aria-label="Fijar en acceso rápido Quitar polvo"]')!.click());
  expect(onUpdateCare).toHaveBeenCalledWith('dust', { quickTrack: true });
  act(() => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
  expect(onOpenCare).toHaveBeenCalledWith('dust');
  expect(onAddTask).not.toHaveBeenCalled();
});

it('marca los pasos y guarda nota, texto, orden, altas y bajas desde el timer de un cuidado', () => {
  const checklist = [{ id: 'a', text: 'Preparar', done: false }, { id: 'b', text: 'Limpiar', done: true }, { id: 'c', text: 'Quitar', done: false }];
  const care = { id: 'sink', userId: 'u', category: 'HOME', text: 'Limpiar fregadero', createdAt: '2026-12-01',
    spaceId: 'kitchen', intervalValue: 1, intervalUnit: 'días' as const, notes: 'Usar paño', checklist };
  const onUpdateCare = vi.fn();
  const onUpdateTask = vi.fn();
  const viewport = Object.assign(new EventTarget(), { height: 800, offsetTop: 0 });
  vi.stubGlobal('visualViewport', viewport);
  vi.stubGlobal('innerHeight', 800);
  const container = mountOmnibar({
    isMobilePanel: true,
    careInventory: { cares: [care], assets: [], spaces: [], careBlocks: [] }, onUpdateCare, onUpdateTask,
    activeTimer: { taskId: care.id, careText: care.text, startTime: new Date().toISOString(), elapsedSeconds: 0, isRunning: false },
  });
  const click = (label: string) => act(() => [...container.querySelectorAll('button')].find(button =>
    button.getAttribute('aria-label') === label || button.textContent?.trim() === label)!.click());
  const type = (element: HTMLInputElement | HTMLTextAreaElement, value: string) => act(() => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), 'value')!.set!.call(element, value);
    element.dispatchEvent(new Event('input', { bubbles: true }));
  });
  expect(container.textContent).toContain('Usar paño');
  click('Preparar');
  expect(onUpdateCare).toHaveBeenCalledWith('sink', { checklist: [{ ...checklist[0], done: true }, ...checklist.slice(1)] });
  click('Editar nota y pasos');
  viewport.height = 380;
  viewport.dispatchEvent(new Event('resize'));
  expect((container.firstElementChild as HTMLElement).style.bottom).toBe('420px');
  expect((container.firstElementChild as HTMLElement).style.maxHeight).toBe('323px');
  type(container.querySelector('textarea')!, 'Usar agua');
  act(() => container.querySelector('[aria-label="Reordenar paso 2"]')!
    .dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true })));
  type(container.querySelector<HTMLInputElement>('[aria-label="Paso 1"]')!, 'Fregar');
  click('Quitar paso 3');
  click('Añadir paso');
  type(container.querySelector<HTMLInputElement>('[aria-label="Paso 3"]')!, 'Secar');
  click('Guardar nota y pasos');
  expect(onUpdateCare).toHaveBeenLastCalledWith('sink', { notes: 'Usar agua', checklist: [
    { id: 'b', text: 'Fregar', done: true }, checklist[0],
    { id: expect.any(String), text: 'Secar', done: false },
  ] });
  expect(onUpdateTask).not.toHaveBeenCalled();
});
