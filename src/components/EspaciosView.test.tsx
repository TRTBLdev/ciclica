// @vitest-environment happy-dom
import { act, useState } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import EspaciosView from './EspaciosView';
import { createDefaultConfig } from '../data/defaults';
import type { CareInventory } from '../types';

it('creates a root space while another is open, then moves an existing child to the area root', () => {
  const reactEnvironment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
  const original = reactEnvironment.IS_REACT_ACT_ENVIRONMENT;
  reactEnvironment.IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const config = { ...createDefaultConfig('user'), areas: { HOME: 'teal', WORK: 'blue' } };
  const base = { userId: 'user', category: 'HOME', createdAt: '2026-12-04', logs: [] };
  let latest: CareInventory;
  const onPlay = vi.fn();
  const onCheck = vi.fn();
  function Harness() {
    const [inventory, setInventory] = useState<CareInventory>({ spaces: [
      { ...base, id: 'house', name: 'Casa' }, { ...base, id: 'kitchen', parentSpaceId: 'house', name: 'Cocina' },
    ], assets: [], cares: [{
      ...base, id: 'sweep', text: 'Barrer', spaceId: 'house', intervalUnit: 'días', intervalValue: 7,
      checklist: [{ id: 'chairs', text: 'Mover sillas', done: false }],
    }], careBlocks: [] });
    latest = inventory;
    return <EspaciosView config={config} inventory={inventory} tasks={[]} history={[]} initialDetail="house"
      onUpdate={setInventory} onCheck={onCheck} onPlay={onPlay} onLinkedTask={vi.fn()} />;
  }
  const click = (label: string) => {
    const target = [...document.querySelectorAll('button')].find(button => button.textContent?.trim() === label);
    expect(target, label).toBeTruthy();
    act(() => target!.click());
  };
  const action = (label: string, care: string) => {
    act(() => host.querySelector<HTMLButtonElement>('button[aria-label="Más acciones de ' + care + '"]')!.click());
    click(label);
  };
  const submit = () => act(() => host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
  try {
    act(() => root.render(<Harness />));
    expect(host.querySelector('button[aria-pressed="true"]')?.textContent).toBe('Por Espacios');
    expect(host.querySelector('button[aria-current="true"]')?.classList.contains('border-l-2')).toBe(true);
    click('Por Prioridad');
    expect(host.querySelector('[role="combobox"][aria-label="Área"]')).toBeNull();
    click('Filtros');
    const areaFilter = host.querySelector<HTMLButtonElement>('[role="combobox"][aria-label="Área"]')!;
    act(() => areaFilter.click());
    const availableHome = [...document.querySelectorAll<HTMLElement>('[role="option"]')]
      .find(option => option.textContent?.trim() === 'HOME')!;
    act(() => availableHome.click());
    expect(areaFilter.textContent).toContain('HOME');
    act(() => areaFilter.click());
    expect(document.querySelector('[role="option"][aria-selected="true"]')?.textContent).toContain('HOME');
    click('Por Espacios');
    expect(host.querySelector('progress')?.value).toBe(0);
    expect(host.querySelector('button[aria-label="Mover sillas"]')).toBeNull();
    act(() => host.querySelector<HTMLButtonElement>('button[aria-label="Mostrar detalles de Barrer"]')!.click());
    const step = host.querySelector<HTMLButtonElement>('button[aria-label="Mover sillas"]')!;
    act(() => step.click());
    expect(host.querySelector('progress')?.value).toBe(1);
    expect(latest!.cares[0].checklist?.[0].done).toBe(true);
    const timer = host.querySelector<HTMLButtonElement>('[aria-label="Iniciar timer de Barrer"]')!;
    const complete = host.querySelector<HTMLButtonElement>('[aria-label="Completar Barrer"]')!;
    expect(timer.textContent).toBe('');
    expect(complete.textContent).toBe('');
    expect(timer.querySelector('svg polygon')).toBeTruthy();
    expect(complete.querySelector('svg.lucide-circle-check')).toBeTruthy();
    act(() => { timer.click(); complete.click(); });
    expect(onPlay).toHaveBeenCalledWith('sweep', expect.objectContaining({ spaceIds: ['house'] }), 'Barrer');
    expect(onCheck).toHaveBeenCalledWith('sweep', expect.objectContaining({ spaceIds: ['house'] }), 'Barrer');
    action('Pausar', 'Barrer');
    expect(timer.disabled).toBe(true);
    expect(complete.disabled).toBe(true);
    action('Reanudar', 'Barrer');
    action('Eliminar cuidado', 'Barrer');
    click('Confirmar eliminación');
    expect(latest!.cares).toHaveLength(0);
    const empty = [...host.querySelectorAll('nav button')].find(button => button.textContent?.trim() === 'WORK');
    expect(empty?.getAttribute('aria-expanded')).toBe('false');
    act(() => host.querySelector<HTMLButtonElement>('button[aria-label="Desplegar Casa"]')!.click());
    const toggle = host.querySelector<HTMLButtonElement>('button[aria-label="Plegar Casa"]')!;
    act(() => toggle.click());
    expect(host.querySelector('article h2')?.textContent).toBe('Casa');
    act(() => host.querySelector<HTMLButtonElement>('button[aria-label="Desplegar Casa"]')!.click());
    click('Añadir cuidado');
    expect(host.querySelector('section[aria-label="Datos del cuidado"] input[name="name"]')?.classList.contains('border-b-2')).toBe(true);
    host.querySelector<HTMLInputElement>('input[name="name"]')!.value = 'Lubricar';
    host.querySelector<HTMLInputElement>('input[name="lastExecutedAt"]')!.value = '2026-12-01';
    host.querySelector<HTMLTextAreaElement>('textarea[name="notes"]')!.value = 'Aceite 3-en-1, no WD-40';
    submit();
    expect(latest!.cares[0]).toMatchObject({ lastExecutedAt: '2026-12-01', notes: 'Aceite 3-en-1, no WD-40' });
    expect(host.querySelector('article')?.textContent).not.toContain('Aceite 3-en-1, no WD-40');
    action('Editar cuidado', 'Lubricar');
    host.querySelector<HTMLInputElement>('input[name="lastExecutedAt"]')!.value = '';
    host.querySelector<HTMLTextAreaElement>('textarea[name="notes"]')!.value = '';
    submit();
    expect(latest!.cares[0].lastExecutedAt).toBeUndefined();
    expect(latest!.cares[0].notes).toBeUndefined();
    const careId = latest!.cares[0].id;
    action('Editar cuidado', 'Lubricar');
    host.querySelector<HTMLInputElement>('input[name="name"]')!.value = 'Cambio descartado';
    click('Cancelar');
    expect(host.querySelector('form')).toBeNull();
    expect(latest!.cares.find(care => care.id === careId)?.text).toBe('Lubricar');
    click('Nuevo espacio');
    host.querySelector<HTMLInputElement>('input[name="name"]')!.value = 'Patio';
    submit();
    expect(latest!.spaces.find(space => space.name === 'Patio')?.parentSpaceId).toBeUndefined();
    click('Cocina');
    click('Mover');
    host.querySelector<HTMLSelectElement>('select[name="parent"]')!.value = '';
    submit();
    expect(latest!.spaces.find(space => space.id === 'kitchen')?.parentSpaceId).toBeUndefined();
    click('Editar');
    host.querySelector<HTMLInputElement>('input[name="name"]')!.value = 'Cocina principal';
    submit();
    expect(latest!.spaces.find(space => space.id === 'kitchen')?.name).toBe('Cocina principal');
    click('Eliminar');
    click('Confirmar eliminación de Cocina principal');
    expect(latest!.spaces.some(space => space.id === 'kitchen')).toBe(false);
    act(() => (empty as HTMLButtonElement).click());
    const work = empty!.closest('section')!;
    act(() => [...work.querySelectorAll('button')].find(button => button.textContent?.trim() === 'Nuevo espacio')!.click());
    host.querySelector<HTMLInputElement>('input[name="name"]')!.value = 'Taller';
    submit();
    const workshop = latest!.spaces.find(space => space.name === 'Taller')!;
    expect(workshop.category).toBe('WORK');
    click('Casa');
    action('Editar cuidado', 'Lubricar');
    host.querySelector<HTMLInputElement>('input[name="hora"]')!.value = '14:30';
    host.querySelector<HTMLInputElement>('input[name="lastExecutedAt"]')!.value = '2026-12-01';
    click('Añadir paso');
    const input = host.querySelector<HTMLInputElement>('input[aria-label="Paso 1"]')!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'Quitar polvo');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    submit();
    act(() => host.querySelector<HTMLButtonElement>('button[aria-label="Mostrar detalles de Lubricar"]')!.click());
    act(() => host.querySelector<HTMLButtonElement>('button[aria-label="Quitar polvo"]')!.click());
    action('Duplicar cuidado', 'Lubricar');
    host.querySelector<HTMLSelectElement>('select[name="parent"]')!.value = workshop.id;
    submit();
    const [originalCare, copy] = latest!.cares;
    expect(originalCare.checklist?.[0].done).toBe(true);
    expect(copy).toMatchObject({ category: 'WORK', spaceId: workshop.id, hora: '14:30', checklist: [{ text: 'Quitar polvo', done: false }] });
    expect(copy.lastExecutedAt).toBeUndefined();
    expect(copy.checklist?.[0].id).not.toBe(originalCare.checklist?.[0].id);
    action('Mover cuidado', 'Lubricar');
    host.querySelector<HTMLSelectElement>('select[name="parent"]')!.value = workshop.id;
    submit();
    expect(latest!.cares[0]).toMatchObject({ id: careId, category: 'WORK', spaceId: workshop.id, lastExecutedAt: '2026-12-01' });
  } finally {
    act(() => root.unmount());
    host.remove();
    reactEnvironment.IS_REACT_ACT_ENVIRONMENT = original;
  }
});

it('renders distinct markers for each urgency state and keeps the elapsed label separate', () => {
  const createdAt = new Date().toISOString();
  const config = { ...createDefaultConfig('user'), areas: { HOME: 'teal' } };
  const baseline = { userId: 'user', category: 'HOME', createdAt };
  const cares = [0, 3.5, 5].map((days, index) => ({
    ...baseline, id: 'care-' + index, text: 'Care ' + index, spaceId: 'room', intervalValue: 4,
    intervalUnit: 'días' as const, lastExecutedAt: new Date(Date.now() - days * 86_400_000).toISOString(),
  }));
  const html = renderToStaticMarkup(<EspaciosView config={config} tasks={[]} history={[]}
    inventory={{ spaces: [{ ...baseline, id: 'room', name: 'Sala', logs: [] }], assets: [], careBlocks: [], cares }}
    onUpdate={vi.fn()} onPlay={vi.fn()} onCheck={vi.fn()} onLinkedTask={vi.fn()} />);
  expect(html).toContain('bg-teal-600');
  expect(html).toContain('bg-amber-500');
  expect(html).toContain('bg-violet-500');
  expect(html).toContain(' · Hoy');
  expect(html).toContain(' · Hace ');
});
