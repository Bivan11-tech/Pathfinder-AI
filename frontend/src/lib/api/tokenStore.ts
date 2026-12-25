/**
 * Option A Token Store:
 * - Access token kept strictly in JS memory (never written to Web Storage).
 * - Refresh token stored in sessionStorage (tab-scoped, cleared on tab close/logout).
 * - Safe during SSR (no window access on server).
 * - Never logs token values.
 */

const REFRESH_STORAGE_KEY = "pathfinder.refresh_token";

let inMemoryAccessToken: string | null = null;
let inMemoryRefreshToken: string | null = null;

function getSessionStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export const tokenStore = {
  getAccessToken(): string | null {
    return inMemoryAccessToken;
  },

  getRefreshToken(): string | null {
    if (inMemoryRefreshToken) return inMemoryRefreshToken;
    const storage = getSessionStorage();
    if (!storage) return null;
    const stored = storage.getItem(REFRESH_STORAGE_KEY);
    if (stored) {
      inMemoryRefreshToken = stored;
    }
    return stored;
  },

  setTokens(accessToken: string, refreshToken: string): void {
    inMemoryAccessToken = accessToken;
    inMemoryRefreshToken = refreshToken;
    const storage = getSessionStorage();
    if (storage) {
      storage.setItem(REFRESH_STORAGE_KEY, refreshToken);
    }
  },

  clear(): void {
    inMemoryAccessToken = null;
    inMemoryRefreshToken = null;
    const storage = getSessionStorage();
    if (storage) {
      storage.removeItem(REFRESH_STORAGE_KEY);
    }
  },
};
