"use client";

/**
 * Typed fetch client for the platform API.
 *
 * - Base URL is same-origin `/api/v1`, proxied to the NestJS API by a Next.js
 *   rewrite, so httpOnly auth cookies flow without CORS.
 * - Adds `X-Organisation-Id` from the persisted org store on org-scoped routes.
 * - Unwraps the `{ data }` envelope and throws `ApiError` on failures.
 * - On 401, transparently refreshes the session once, then retries; if that
 *   still fails the user is sent back to /login.
 */

import type { ApiResponse } from "@platform/shared-types";
import { getSelectedOrgId } from "./stores";

export const API_BASE = "/api/v1";

// The access token is httpOnly, but login/refresh responses also return it in
// the body. Reading only its `exp` claim lets us refresh BEFORE it expires, so
// ordinary use never produces a 401 in the browser console.
const ACCESS_EXP_KEY = "aisales:accessExp";
const REFRESH_MARGIN_MS = 60_000;

function isCredentialAttempt(path: string): boolean {
  return (
    path.startsWith("/auth/login") ||
    path.startsWith("/auth/mfa/login") ||
    path.startsWith("/auth/register") ||
    path.startsWith("/auth/password-reset/")
  );
}

function decodeAccessExpiry(token: unknown): number | null {
  if (typeof token !== "string") return null;
  try {
    const part = token.split(".")[1];
    if (!part) return null;
    const padded = part.replace(/-/g, "+").replace(/_/g, "/").padEnd(
      Math.ceil(part.length / 4) * 4, "=",
    );
    const payload = JSON.parse(atob(padded)) as { exp?: number };
    return typeof payload.exp === "number" ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}

function rememberToken(data: unknown): void {
  if (typeof window === "undefined") return;
  const token = (data as { accessToken?: unknown } | null)?.accessToken;
  const exp = decodeAccessExpiry(token);
  if (exp) localStorage.setItem(ACCESS_EXP_KEY, String(exp));
}

async function rememberTokenFromResponse(response: Response): Promise<void> {
  if (!response.ok) return;
  try {
    const body = (await response.json()) as ApiResponse<unknown>;
    rememberToken(body.data);
  } catch {
    // Ignore a malformed refresh body; the caller still knows the status.
  }
}

async function refreshSession(): Promise<boolean> {
  const response = await fetch(`${API_BASE}/auth/refresh`, {
    method: "POST",
    credentials: "include",
  });
  await rememberTokenFromResponse(response);
  return response.ok;
}

export class ApiError extends Error {
  readonly statusCode: number;
  readonly code?: string;
  readonly details?: unknown;

  constructor(
    statusCode: number,
    message: string,
    code?: string,
    details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

type QueryValue = string | number | boolean | null | undefined;

interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  query?: Record<string, QueryValue>;
  /** Return the raw text body (e.g. CSV export) instead of unwrapping JSON. */
  raw?: boolean;
  /** Internal: skip the automatic refresh-and-retry on 401. */
  retried?: boolean;
}

/** Paths that are not org-scoped and must never carry the org header. */
function isOrgScoped(path: string): boolean {
  return !(
    path.startsWith("/auth/") ||
    path === "/auth" ||
    path.startsWith("/organisations/invitations/")
  );
}

let redirectingToLogin = false;

function redirectToLogin(): void {
  if (typeof window === "undefined" || redirectingToLogin) return;
  redirectingToLogin = true;
  localStorage.removeItem(ACCESS_EXP_KEY);
  window.location.assign("/login?reason=unauthenticated");
}

function buildUrl(path: string, query?: Record<string, QueryValue>): string {
  const search = new URLSearchParams();
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value === null || value === undefined || value === "") continue;
      search.set(key, String(value));
    }
  }
  const encoded = search.toString();
  return `${API_BASE}${path}${encoded ? `?${encoded}` : ""}`;
}

async function parseErrorBody(response: Response): Promise<ApiError> {
  let message = `Request failed with status ${response.status}`;
  let code: string | undefined;
  let details: unknown;
  try {
    const body = (await response.json()) as {
      message?: unknown;
      code?: unknown;
      details?: unknown;
    };
    if (typeof body.message === "string") {
      message = body.message;
    } else if (Array.isArray(body.message) && body.message.length > 0) {
      // class-validator style arrays of constraint messages
      message = body.message.filter((m) => typeof m === "string").join("; ");
    }
    if (typeof body.code === "string") code = body.code;
    details = body.details;
  } catch {
    // Non-JSON error body — keep the generic message.
  }
  return new ApiError(response.status, message, code, details);
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = "GET", body, query, raw = false, retried = false } = options;

  // Proactively rotate an expiring access token (unless this call is itself an
  // auth endpoint) so `/auth/me` and friends don't emit avoidable 401s.
  if (!retried && typeof window !== "undefined" && path !== "/auth/refresh" &&
      path !== "/auth/logout" && !isCredentialAttempt(path)) {
    const exp = Number(localStorage.getItem(ACCESS_EXP_KEY) ?? 0);
    if (exp && Date.now() >= exp - REFRESH_MARGIN_MS) {
      await refreshSession(); // failure falls through to the normal 401 path
    }
  }

  const headers: Record<string, string> = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (isOrgScoped(path)) {
    const orgId = getSelectedOrgId();
    if (orgId) headers["X-Organisation-Id"] = orgId;
  }

  const response = await fetch(buildUrl(path, query), {
    method,
    headers,
    credentials: "include",
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (!response.ok) {
    // Credential-entry endpoints must surface their own 401/409 to the form
    // instead of triggering a refresh-and-redirect cycle.
    if (response.status === 401 && !retried && !isCredentialAttempt(path)) {
      // Try one silent refresh (cookies), then replay the original request.
      if (await refreshSession()) {
        return request<T>(path, { ...options, retried: true });
      }
      redirectToLogin();
      throw new ApiError(401, "Session expired");
    }
    if (response.status === 401) {
      if (!isCredentialAttempt(path)) redirectToLogin();
      throw await parseErrorBody(response);
    }
    throw await parseErrorBody(response);
  }

  if (raw) {
    return (await response.text()) as T;
  }

  const payload = (await response.json()) as ApiResponse<T>;
  if (path === "/auth/logout") {
    if (typeof window !== "undefined") localStorage.removeItem(ACCESS_EXP_KEY);
  } else if (path.startsWith("/auth/")) {
    rememberToken(payload.data);
  }
  return payload.data;
}

export const api = {
  get<T>(path: string, query?: Record<string, QueryValue>): Promise<T> {
    return request<T>(path, { method: "GET", query });
  },
  post<T>(path: string, body?: unknown, query?: Record<string, QueryValue>): Promise<T> {
    return request<T>(path, { method: "POST", body, query });
  },
  put<T>(path: string, body?: unknown): Promise<T> {
    return request<T>(path, { method: "PUT", body });
  },
  patch<T>(path: string, body?: unknown): Promise<T> {
    return request<T>(path, { method: "PATCH", body });
  },
  delete<T>(path: string): Promise<T> {
    return request<T>(path, { method: "DELETE" });
  },
  /** Download a text/CSV response as a file in the browser. */
  async download(path: string, filename: string): Promise<void> {
    const text = await request<string>(path, { method: "GET", raw: true });
    if (typeof document === "undefined") return;
    const blob = new Blob([text], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    URL.revokeObjectURL(url);
  },
};
