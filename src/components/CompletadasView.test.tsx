// @vitest-environment happy-dom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { URL as FileURL } from 'node:url';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { AppTask, CareInventory, HistoryRecord } from '../types';
import CompletadasView from './CompletadasView';
import { ToastProvider } from './ToastProvider';

const { showToast } = vi.hoisted(() => ({ showToast: vi.fn() }));
vi.mock('./ToastProvider', () => ({
  ToastProvider: ({ children }: { children: React.ReactNode }) => children,
  useToast: () => ({ showToast }),
}));

const makeTask = (id: string, text: string): AppTask => ({
  id,
  userId: 'local_user',
  text,
  type: 'Tarea',
  completed: false,
  createdAt: new Date().toISOString(),
});

const makeRecord = (id: string, taskId: string, date: string): HistoryRecord => ({
  id,
  userId: 'local_user',
  taskId,
  date,
  createdAt: date,
  duration: 0.5,
  isCompletion: false,
});

describe('completed history view', () => {
  it('shows the saved care and habit percentages beside the status, without inventing missing percentages', () => {
    const now = new Date().toISOString();
    const noop = () => undefined;
    const habit = { ...makeTask('habit', 'Hábito con cierre parcial'), type: 'Hábito' as const };
    const careContext = { category: 'HOME', label: 'Cocina', spaceIds: ['room'] };
    const record = (id: string, completionPercent?: number): HistoryRecord => ({
      ...makeRecord(id, id, now), isCompletion: true, taskSnapshotText: id, careContext, completionPercent,
    });
    const host = document.createElement('div');
    host.innerHTML = renderToStaticMarkup(<CompletadasView config={null} tasks={[habit]}
      history={[record('sin checklist'), record('con cero', 0), record('todo hecho', 100),
        { ...makeRecord('habit-log', habit.id, now), isCompletion: true, completionPercent: 67 }]}
      onToggleTask={noop} onDeleteTask={noop} onUpdateTask={noop} onAddTask={noop}
      onUpdateHistory={noop} onDeleteHistory={noop} />);
    const states = [...host.querySelectorAll('small,span')]
      .map(node => node.textContent)
      .filter(value => /^(Cierre parcial|✓ Completado)(?: · \d+ %)?$/.test(value ?? ''));
    expect(states).toEqual(expect.arrayContaining(['✓ Completado', 'Cierre parcial · 0 %', '✓ Completado · 100 %', 'Cierre parcial · 67 %']));
    expect(states).toHaveLength(4);
    expect(host.textContent).not.toContain('% de pasos');
  });

  it('registers tasks and historical cares from the same entry without changing the care checklist', async () => {
    const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
    const previous = environment.IS_REACT_ACT_ENVIRONMENT;
    environment.IS_REACT_ACT_ENVIRONMENT = true;
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    const task = makeTask('read', 'Lectura');
    const base = { userId: 'local_user', category: 'HOME', createdAt: '2026-01-01', logs: [] };
    const checklist = [{ id: 'sink', text: 'Limpiar el fregadero', done: true }];
    const inventory: CareInventory = {
      spaces: [{ ...base, id: 'kitchen', name: 'Cocina' }],
      assets: [], careBlocks: [],
      cares: [{ ...base, id: 'clean', text: 'Limpiar cocina', spaceId: 'kitchen', intervalValue: 1, intervalUnit: 'días', checklist }],
    };
    const add = vi.fn();
    const toggle = vi.fn();
    const noop = () => undefined;
    const click = (selector: string) => act(() => document.querySelector<HTMLElement>(selector)!.click());
    const button = (label: string) => [...host.querySelectorAll('button')].find(item => item.textContent?.trim() === label)!;
    const press = (label: string) => act(() => button(label).click());
    const fill = (selector: string, value: string) => act(() => {
      const input = host.querySelector<HTMLInputElement>(selector)!;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const save = () => act(async () => {
      const submit = button('Guardar registro');
      expect(submit.disabled).toBe(false);
      const form = document.getElementById(submit.getAttribute('form')!)!;
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    const openTask = () => {
      press('Registrar sesión');
      fill('input[placeholder="Buscar tarea o hábito…"]', 'Lectura');
      click('nav[aria-label="Elementos para registrar"] button');
    };
    const openCare = () => {
      press('Registrar sesión');
      click('input[type="radio"]:not(:checked)');
      click('button[aria-label="Cuidado"]');
      click('[role="option"]:last-child');
    };
    try {
      act(() => root.render(<ToastProvider><CompletadasView config={null} tasks={[task]} history={[]}
        careInventory={inventory} careHistoryTarget="kitchen" clearCareHistoryTarget={noop}
        onToggleTask={toggle} onDeleteTask={noop} onUpdateTask={noop} onAddTask={noop}
        onUpdateHistory={noop} onDeleteHistory={noop} onAddHistory={add} /></ToastProvider>));
      expect(host.textContent).toMatch(/Historial de sesiones[\s\S]*Registrar sesión[\s\S]*Quitar filtro de ficha/);
      expect(button('Guardar registro')).toBeUndefined();
      openTask();
      await save();
      expect(toggle).toHaveBeenCalledWith(task, 1, expect.any(String), expect.any(String));

      openTask();
      click('form input[type="checkbox"]');
      await save();
      expect(add).toHaveBeenLastCalledWith(expect.objectContaining({ taskId: 'read', isCompletion: false, duration: 1 }));

      openCare();
      fill('form input[type="datetime-local"]', '2099-01-01T09:00');
      await save();
      expect(host.querySelector('[role="alert"]')?.textContent).toContain('futuro');
      expect(add).toHaveBeenCalledTimes(1);
      fill('form input[type="datetime-local"]', '2026-01-01T09:00');
      fill('form input[max="100"]', '75');
      await save();
      expect(add).toHaveBeenLastCalledWith(expect.objectContaining({
        taskId: 'clean', isCompletion: true, completionPercent: 75, duration: 0,
        careContext: { category: 'HOME', label: 'Cocina', spaceIds: ['kitchen'], assetId: undefined },
      }));
      expect(button('Guardar registro')).toBeUndefined();

      openCare();
      fill('form input[type="datetime-local"]', '2026-01-01T10:00');
      click('form input[type="checkbox"]');
      fill('form input[type="number"]', '30');
      await save();
      expect(add).toHaveBeenLastCalledWith(expect.objectContaining({
        taskId: 'clean', isCompletion: false, duration: 0.5, completionPercent: undefined,
      }));
      expect(inventory.cares[0].checklist).toEqual([{ id: 'sink', text: 'Limpiar el fregadero', done: true }]);
      expect(showToast).toHaveBeenCalledWith('Registro guardado en el historial', 'success');
    } finally {
      act(() => root.unmount());
      host.remove();
      environment.IS_REACT_ACT_ENVIRONMENT = previous;
    }
  });

  it('renders the last seven days by default', () => {
    const recentTask = makeTask('recent', 'Sesión reciente');
    const oldTask = makeTask('old', 'Sesión antigua');
    const oldDate = new Date();
    oldDate.setDate(oldDate.getDate() - 10);

    const markup = renderToStaticMarkup(
      <ToastProvider>
        <CompletadasView
          config={null}
          tasks={[recentTask, oldTask]}
          history={[
            makeRecord('recent-log', recentTask.id, new Date().toISOString()),
            makeRecord('old-log', oldTask.id, oldDate.toISOString()),
          ]}
          onToggleTask={() => undefined}
          onDeleteTask={() => undefined}
          onUpdateTask={() => undefined}
          onAddTask={() => undefined}
          onUpdateHistory={() => undefined}
          onDeleteHistory={() => undefined}
          onAddHistory={() => undefined}
        />
      </ToastProvider>,
    );

    expect(markup).toMatch(/role="combobox"[^>]*aria-label="Período del historial"/);
    expect(markup).toContain('Últimos 7 días');
    expect(markup).toContain('Sesión reciente');
    expect(markup).not.toContain('Sesión antigua');
  });

  it('uses a four-section grid at the widest breakpoint', () => {
    const source = readFileSync(new FileURL('./CompletadasView.tsx', import.meta.url), 'utf8');
    const bitacoraSource = readFileSync(new FileURL('./BitacoraView.tsx', import.meta.url), 'utf8');

    expect(source).toContain('max-w-[1600px]');
    expect(source).toContain('grid-cols-1 xl:grid-cols-2 2xl:grid-cols-4');
    expect(source).not.toContain('grid-cols-1 lg:grid-cols-3 gap-8');
    expect(bitacoraSource).not.toContain('>Completadas</h2>');
  });
});
