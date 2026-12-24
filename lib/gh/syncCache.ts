const SYNC_OVERVIEW_TTL_MS = 10_000;
const syncCache = new Map<string, { expiresAt: number; payload: unknown }>();

export function getSyncOverviewCache<T>(userId: string): T | null {
  const entry = syncCache.get(userId);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    syncCache.delete(userId);
    return null;
  }
  return entry.payload as T;
}

export function setSyncOverviewCache(userId: string, payload: unknown): void {
  syncCache.set(userId, {
    expiresAt: Date.now() + SYNC_OVERVIEW_TTL_MS,
    payload,
  });
}

export function invalidateSyncOverviewCache(userId: string): void {
  syncCache.delete(userId);
}
