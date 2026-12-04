export const getDataKeys = (userId: string) => ({
  inventory: `ciclica_local_inventory_${userId}`,
  tasks: `ciclica_local_tasks_${userId}`,
  config: `ciclica_local_config_${userId}`,
  history: `ciclica_local_history_${userId}`,
  progressSnapshots: `ciclica_local_progress_snapshots_${userId}`,
  intentions: `ciclica_local_intentions_${userId}`,
});

export const getLocal = <T>(key: string, fallback: T): T => {
  try {
    const saved = localStorage.getItem(key);
    return saved ? JSON.parse(saved) : fallback;
  } catch {
    return fallback;
  }
};

export const setLocal = <T>(key: string, val: T) => {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch (e) {
    console.error("Local storage save failed", e);
  }
};

export function recoverLocalWrite(userId: string, storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> = localStorage) {
  const key = `ciclica_local_pending_${userId}`;
  const pending = storage.getItem(key);
  if (!pending) return;
  const values: Record<string, string> = JSON.parse(pending);
  for (const [target, value] of Object.entries(values)) storage.setItem(target, value);
  storage.removeItem(key);
}

export function writeLocalBatch(userId: string, values: Record<string, unknown>, storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> = localStorage) {
  recoverLocalWrite(userId, storage);
  const pending = Object.fromEntries(Object.entries(values).map(([key, value]) => [key, JSON.stringify(value)]));
  storage.setItem(`ciclica_local_pending_${userId}`, JSON.stringify(pending));
  recoverLocalWrite(userId, storage);
}
