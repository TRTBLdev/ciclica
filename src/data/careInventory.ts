import type { CareInventory } from '../types';
import { emptyInventory, readInventory } from '../domain/care';

export function mergeInventory(current: CareInventory, incoming: Record<string, unknown>): CareInventory {
  const next = emptyInventory();
  const decoded = readInventory(incoming);
  for (const key of Object.keys(next) as (keyof CareInventory)[]) {
    const records = new Map<string, CareInventory[keyof CareInventory][number]>(current[key].map(item => [item.id, item] as const));
    for (const item of decoded[key]) {
      const existing = records.get(item.id);
      const winner = !existing || (item.updatedAt ?? item.createdAt) > (existing.updatedAt ?? existing.createdAt) ? item : existing;
      if ('logs' in winner && existing && 'logs' in existing && 'logs' in item) {
        const logs = new Map([...existing.logs, ...item.logs].map(log => [log.id, log]));
        records.set(item.id, { ...winner, logs: [...logs.values()] });
      } else records.set(item.id, winner);
    }
    Object.assign(next, { [key]: [...records.values()] });
  }
  return next;
}

export function validateInventory(inventory: CareInventory): CareInventory {
  const spaces = new Map(inventory.spaces.map(space => [space.id, space]));
  const assets = new Map(inventory.assets.map(asset => [asset.id, asset]));
  for (const space of inventory.spaces) {
    const visited = new Set([space.id]);
    let id = space.parentSpaceId;
    while (id) {
      const parent = spaces.get(id);
      if (!parent || parent.category !== space.category || visited.has(id)) {
        throw new Error('La jerarquía de espacios del respaldo es inválida.');
      }
      visited.add(id);
      id = parent.parentSpaceId;
    }
  }
  for (const asset of inventory.assets) {
    if (asset.spaceId && spaces.get(asset.spaceId)?.category !== asset.category) {
      throw new Error('Un activo hace referencia a un espacio inválido.');
    }
  }
  for (const care of inventory.cares) {
    const owner = care.assetId ? assets.get(care.assetId) : spaces.get(care.spaceId ?? '');
    if (!owner || owner.category !== care.category || (care.assetId && care.spaceId)
      || !Number.isFinite(care.intervalValue) || care.intervalValue <= 0
      || !['días', 'semanas', 'meses'].includes(care.intervalUnit)) {
      throw new Error('El intervalo o la ficha de un cuidado es inválido.');
    }
  }
  if (inventory.careBlocks.some(block => block.spaceId && !spaces.has(block.spaceId))) {
    throw new Error('Una reserva hace referencia a un espacio inválido.');
  }
  return inventory;
}
