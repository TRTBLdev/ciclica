// @vitest-environment happy-dom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import type { CareInventory, HistoryRecord, Intention } from '../types';
import { createDefaultConfig } from '../data/defaults';
import AgendaView from './AgendaView';
import { formatDateOnly } from '../domain/recurrenceProgress';
import IntencionesPanelView from './IntencionesPanelView';

const base = { userId: 'local_user', category: 'HOME', createdAt: '2026-01-01', logs: [] };
const config = createDefaultConfig(base.userId);
const inventory: CareInventory = {
  spaces: [{ ...base, id: 'room', name: 'Cocina' }],
  assets: [],
  cares: [{ ...base, id: 'care', text: 'Dejar cocina limpia', spaceId: 'room', intervalValue: 1, intervalUnit: 'días' }],
  careBlocks: [],
};
const noop = () => undefined;

function withRoot(run: (host: HTMLElement, render: (element: React.ReactNode) => void) => void) {
  const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
  const previous = environment.IS_REACT_ACT_ENVIRONMENT;
  environment.IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  try {
    run(host, element => act(() => root.render(element)));
  } finally {
    act(() => root.unmount());
    host.remove();
    environment.IS_REACT_ACT_ENVIRONMENT = previous;
  }
}

function clickText(root: ParentNode, selector: string, label: string) {
  const element = [...root.querySelectorAll<HTMLElement>(selector)].find(item => item.textContent?.trim() === label);
  expect(element, label).toBeTruthy();
  act(() => element!.click());
}

it('renders only a single scheduled occurrence in Agenda and ignores legacy reservations', () => {
  withRoot((host, render) => {
    const now = new Date(2026, 11, 7, 12);
    vi.useFakeTimers();
    vi.setSystemTime(now);
    const onOpenCare = vi.fn();
    try {
      const current: CareInventory = {
        ...inventory,
        cares: [{ ...inventory.cares[0], hora: '16:00' }],
        careBlocks: [{ ...base, id: 'old', date: formatDateOnly(now), name: 'Reserva anterior', durationMinutes: 30 }],
      };
      const show = (history: HistoryRecord[]) => render(<AgendaView config={{ ...config, separators: [] }} tasks={[]} onUpdateTask={noop}
        careInventory={current} history={history} onOpenCare={onOpenCare} />);
      const careButtons = () => [...host.querySelectorAll<HTMLButtonElement>('button[aria-label="Ver cuidado: Dejar cocina limpia"]')];
      const column = (button: HTMLButtonElement) => [...button.parentElement!.parentElement!.parentElement!.children].indexOf(button.parentElement!.parentElement!);
      show([]);
      expect(careButtons()).toHaveLength(1);
      expect(column(careButtons()[0])).toBe(0);
      act(() => careButtons()[0].click());
      expect(onOpenCare).toHaveBeenCalledWith('care');
      expect(host.textContent).not.toContain('Reserva anterior');
      expect(host.textContent).not.toContain('Reservar cuidado');
      show([{ id: 'done', userId: base.userId, taskId: 'care', isCompletion: true, date: now.toISOString(),
        createdAt: now.toISOString(), careContext: { category: 'HOME', label: 'Cocina', spaceIds: ['room'] } }]);
      expect(careButtons()).toHaveLength(1);
      expect(column(careButtons()[0])).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

it('shows an existing custom care commitment with its original dates and edits it in place', () => {
  withRoot((host, render) => {
    const onUpdateIntention = vi.fn();
    const original: Intention = { id: 'legacy', userId: base.userId, scale: 'quarter',
      createdAt: base.createdAt, periodStart: '2026-03-03', periodEnd: '2026-03-10',
      items: [{ id: 'goal', targetType: 'executions', areaName: 'HOME', targetCount: 2,
        careTarget: { kind: 'care', id: 'care', label: 'Dejar cocina limpia' } }] };
    render(<IntencionesPanelView config={config} careInventory={inventory} intentions={[original]} tasks={[]}
      history={[{ id: 'log', taskId: 'care', userId: base.userId, createdAt: '2026-03-05', date: '2026-03-05T12:00:00',
        duration: 0.5, isCompletion: true, careContext: { category: 'HOME', label: 'Cocina', spaceIds: ['room'] } }]}
      onAddIntention={noop} onUpdateIntention={onUpdateIntention} onDeleteIntention={noop} />);
    expect(host.textContent).toMatch(/Períodos personalizados.*2026-03-03 a 2026-03-10.*Dejar cocina limpia.*1 \/ 2 ejecuciones/);
    act(() => host.querySelector<HTMLButtonElement>('button[aria-label="Editar compromiso: Dejar cocina limpia"]')!.click());
    const form = host.querySelector('form')!;
    const input = form.querySelector<HTMLInputElement>('input[type="number"]')!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '3');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    act(() => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    expect(onUpdateIntention).toHaveBeenCalledWith('legacy', expect.objectContaining({
      items: [expect.objectContaining({ id: 'goal', targetCount: 3 })],
    }));
    expect(onUpdateIntention.mock.lastCall?.[1]).not.toHaveProperty('periodStart');
  });
});

it('creates hours, execution and milestone commitments from the existing quarter form', () => {
  withRoot((host, render) => {
    const add = vi.fn();
    render(<IntencionesPanelView config={config} careInventory={inventory} intentions={[]} tasks={[]} history={[]}
      onAddIntention={add} onUpdateIntention={noop} onDeleteIntention={noop} />);
    const choose = (label: string, name: string) => {
      act(() => host.querySelector<HTMLButtonElement>('button[aria-label="' + label + '"]')!.click());
      clickText(document, '[role="option"]', name);
    };
    clickText(host, 'button', 'Añadir compromiso');
    clickText(host, 'button', 'Espacios, activos y cuidados');
    choose('Seleccionar espacio, activo o cuidado', 'Cocina');
    clickText(host, 'button', 'Guardar compromiso');
    expect(add).toHaveBeenLastCalledWith(expect.objectContaining({ scale: 'quarter', items: [
      expect.objectContaining({ targetType: 'hours', targetHours: 1, careTarget: { kind: 'space', label: 'Cocina', id: 'room' } }),
    ] }));

    clickText(host, 'button', 'Añadir compromiso');
    clickText(host, 'button', 'Espacios, activos y cuidados');
    choose('Seleccionar espacio, activo o cuidado', 'Dejar cocina limpia');
    choose('Métrica del compromiso', 'Ejecuciones');
    clickText(host, 'button', 'Guardar compromiso');
    expect(add).toHaveBeenLastCalledWith(expect.objectContaining({ items: [expect.objectContaining({ targetType: 'executions', targetCount: 1 })] }));

    clickText(host, 'button', 'Añadir compromiso');
    clickText(host, 'button', 'Espacios, activos y cuidados');
    choose('Seleccionar espacio, activo o cuidado', 'Dejar cocina limpia');
    choose('Métrica del compromiso', 'Hito');
    clickText(host, 'button', 'Guardar compromiso');
    expect(add).toHaveBeenLastCalledWith(expect.objectContaining({ items: [
      expect.objectContaining({ targetType: 'completion', careTarget: { kind: 'care', label: 'Dejar cocina limpia', id: 'care' } }),
    ] }));
    expect(add).toHaveBeenCalledTimes(3);
  });
});
