export const DEFAULT_TIMEOUT_MS = 8000;

// Sem limite, uma fonte externa travada segura a página até a Vercel cortar (5 min).
export function fetchWithTimeout(
  url: string | URL,
  init: RequestInit = {},
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<Response> {
  return fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
}
