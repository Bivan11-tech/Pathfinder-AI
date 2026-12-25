import type { TokenResponse } from "@/types/api";
import { ApiError, normalizeApiError } from "./errors";
import { tokenStore } from "./tokenStore";

const AUTH_NO_REFRESH_PATHS = new Set([
  "/api/auth/login",
  "/api/auth/register",
  "/api/auth/refresh",
  "/api/auth/logout",
]);

export function getApiBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_API_URL?.trim();
  const base = configured || "http://localhost:8000";
  return base.replace(/\/+$/, "");
}

function generateRequestId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID().replace(/-/g, "").slice(0, 12);
  }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`.slice(0, 12);
}

export interface ApiRequestOptions extends Omit<RequestInit, "body"> {
  body?: unknown;
  query?: Record<string, string | number | boolean | null | undefined>;
  skipAuth?: boolean;
  /** Internal retry guard: ensures bounded single retry after refresh. */
  _isRetry?: boolean;
}

type SessionInvalidHandler = () => void;

let onSessionInvalid: SessionInvalidHandler | null = null;
let inflightRefreshPromise: Promise<TokenResponse | null> | null = null;

export function setSessionInvalidHandler(handler: SessionInvalidHandler | null): void {
  onSessionInvalid = handler;
}

function buildUrl(
  path: string,
  query?: Record<string, string | number | boolean | null | undefined>,
): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const url = new URL(`${getApiBaseUrl()}${normalizedPath}`);
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value === undefined || value === null || value === "") continue;
      url.searchParams.set(key, String(value));
    }
  }
  return url.toString();
}

async function parseResponseBody(response: Response): Promise<unknown> {
  if (response.status === 204) return null;
  const contentType = response.headers.get("Content-Type") ?? "";
  if (contentType.includes("application/json")) {
    try {
      return await response.json();
    } catch {
      return null;
    }
  }
  try {
    return await response.text();
  } catch {
    return null;
  }
}

/**
 * Single-flight refresh token rotation:
 * If multiple requests hit 401 simultaneously, only ONE POST /api/auth/refresh
 * is executed; all callers await the same promise so rotated tokens are never reused.
 */
export async function refreshAccessTokenSingleFlight(): Promise<TokenResponse | null> {
  if (inflightRefreshPromise) {
    return inflightRefreshPromise;
  }

  const currentRefreshToken = tokenStore.getRefreshToken();
  if (!currentRefreshToken) {
    return null;
  }

  inflightRefreshPromise = (async () => {
    try {
      const response = await fetch(buildUrl("/api/auth/refresh"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Request-ID": generateRequestId(),
        },
        body: JSON.stringify({ refresh_token: currentRefreshToken }),
      });

      if (!response.ok) {
        tokenStore.clear();
        onSessionInvalid?.();
        return null;
      }

      const data = (await response.json()) as TokenResponse;
      if (!data?.access_token || !data?.refresh_token) {
        tokenStore.clear();
        onSessionInvalid?.();
        return null;
      }

      tokenStore.setTokens(data.access_token, data.refresh_token);
      return data;
    } catch {
      // Network failure during refresh: do not destroy refresh token unnecessarily
      // if this was transient; caller receives null / original 401 error.
      return null;
    } finally {
      inflightRefreshPromise = null;
    }
  })();

  return inflightRefreshPromise;
}

export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<T> {
  const { body, query, skipAuth = false, _isRetry = false, headers: customHeaders, ...init } = options;
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;

  const headers = new Headers(customHeaders);
  if (!headers.has("X-Request-ID")) {
    headers.set("X-Request-ID", generateRequestId());
  }
  if (body !== undefined && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  if (!skipAuth) {
    const accessToken = tokenStore.getAccessToken();
    if (accessToken) {
      headers.set("Authorization", `Bearer ${accessToken}`);
    }
  }

  let response: Response;
  try {
    response = await fetch(buildUrl(normalizedPath, query), {
      ...init,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError({
      status: 0,
      code: "network_error",
      message: "Unable to reach the server. Check your connection and try again.",
      isNetworkError: true,
    });
  }

  // Handle expired access token with single-flight refresh and bounded retry (1 max).
  if (
    response.status === 401 &&
    !skipAuth &&
    !_isRetry &&
    !AUTH_NO_REFRESH_PATHS.has(normalizedPath) &&
    tokenStore.getRefreshToken()
  ) {
    const refreshed = await refreshAccessTokenSingleFlight();
    if (refreshed) {
      return apiRequest<T>(normalizedPath, {
        ...options,
        _isRetry: true,
      });
    }
  }

  const parsedBody = await parseResponseBody(response);

  if (!response.ok) {
    throw normalizeApiError(response.status, parsedBody, response.headers);
  }

  return parsedBody as T;
}

/** Test-only helper to ensure clean module state between unit tests. */
export function _resetClientStateForTests(): void {
  inflightRefreshPromise = null;
  onSessionInvalid = null;
}
