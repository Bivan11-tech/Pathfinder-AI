import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  _resetClientStateForTests,
  apiRequest,
  setSessionInvalidHandler,
} from "../client";
import { ApiError } from "../errors";
import { tokenStore } from "../tokenStore";

function jsonResponse(body: unknown, status = 200, headers?: Record<string, string>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
  });
}

describe("apiRequest & single-flight refresh", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    tokenStore.clear();
    _resetClientStateForTests();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("attaches Bearer token and X-Request-ID header", async () => {
    tokenStore.setTokens("access-123", "refresh-123");
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);

    const data = await apiRequest<{ ok: boolean }>("/api/auth/me");
    expect(data).toEqual({ ok: true });

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const headers = new Headers(init.headers);
    expect(headers.get("Authorization")).toBe("Bearer access-123");
    expect(headers.get("X-Request-ID")).toBeTruthy();
  });

  it("performs a single refresh call for concurrent 401 responses", async () => {
    tokenStore.setTokens("expired-access", "refresh-v1");
    let refreshCalls = 0;

    const fetchMock = vi.fn().mockImplementation(async (input: string, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      if (input.endsWith("/api/auth/refresh")) {
        refreshCalls += 1;
        await new Promise((r) => setTimeout(r, 25));
        const sent = JSON.parse(String(init?.body));
        expect(sent.refresh_token).toBe("refresh-v1");
        return jsonResponse({
          access_token: "fresh-access",
          refresh_token: "refresh-v2",
          token_type: "bearer",
          expires_in: 1800,
        });
      }
      if (headers.get("Authorization") === "Bearer fresh-access") {
        return jsonResponse({ path: input });
      }
      return jsonResponse({ error: { code: "http_401", message: "Expired" } }, 401);
    });
    vi.stubGlobal("fetch", fetchMock);

    const results = await Promise.all([
      apiRequest<{ path: string }>("/api/auth/me"),
      apiRequest<{ path: string }>("/api/students/S1/dashboard"),
      apiRequest<{ path: string }>("/api/students/S1/profile"),
    ]);

    expect(refreshCalls).toBe(1);
    expect(results).toHaveLength(3);
    expect(tokenStore.getAccessToken()).toBe("fresh-access");
    expect(tokenStore.getRefreshToken()).toBe("refresh-v2");
  });

  it("clears session and notifies handler when refresh fails", async () => {
    tokenStore.setTokens("expired-access", "revoked-refresh");
    const onInvalid = vi.fn();
    setSessionInvalidHandler(onInvalid);

    const fetchMock = vi.fn().mockImplementation(async (input: string) => {
      if (input.endsWith("/api/auth/refresh")) {
        return jsonResponse({ error: { code: "http_401", message: "Revoked" } }, 401);
      }
      return jsonResponse({ error: { code: "http_401", message: "Expired" } }, 401);
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(apiRequest("/api/auth/me")).rejects.toBeInstanceOf(ApiError);
    expect(onInvalid).toHaveBeenCalledTimes(1);
    expect(tokenStore.getAccessToken()).toBeNull();
    expect(tokenStore.getRefreshToken()).toBeNull();
  });

  it("never refreshes on auth endpoints", async () => {
    tokenStore.setTokens("old-access", "old-refresh");
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ error: { code: "http_401", message: "Bad creds" } }, 401));
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      apiRequest("/api/auth/login", {
        method: "POST",
        body: { email: "a@b.com", password: "wrong" },
      }),
    ).rejects.toMatchObject({ status: 401, message: "Bad creds" });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("bounds retry to one attempt when retried request still returns 401", async () => {
    tokenStore.setTokens("expired-access", "refresh-v1");
    let meCalls = 0;
    let refreshCalls = 0;

    const fetchMock = vi.fn().mockImplementation(async (input: string) => {
      if (input.endsWith("/api/auth/refresh")) {
        refreshCalls += 1;
        return jsonResponse({
          access_token: "still-bad",
          refresh_token: "refresh-v2",
          token_type: "bearer",
          expires_in: 1800,
        });
      }
      meCalls += 1;
      return jsonResponse({ error: { code: "http_401", message: "Unauthorized" } }, 401);
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(apiRequest("/api/auth/me")).rejects.toMatchObject({ status: 401 });
    expect(refreshCalls).toBe(1);
    expect(meCalls).toBe(2);
  });

  it("normalizes network failures into ApiError", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    await expect(apiRequest("/api/health", { skipAuth: true })).rejects.toMatchObject({
      status: 0,
      code: "network_error",
      isNetworkError: true,
    });
  });
});
