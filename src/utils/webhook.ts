import type { WebhookMethod } from '../types/watch';

export interface WebhookResult {
  ok: boolean;
  statusText: string;
  durationMs: number;
}

/**
 * Dispatches an HTTP webhook (GET or POST) for iOS Apple Shortcuts, n8n, Make, or local APIs.
 * Falls back to `no-cors` if a strict CORS endpoint blocks preflight/response reading,
 * so fire-and-forget local/shortcut triggers still succeed from Bluefy.
 */
export async function triggerWebhook(
  rawUrl: string,
  method: WebhookMethod,
  payload: Record<string, unknown>,
): Promise<WebhookResult> {
  const url = rawUrl.trim();
  if (!url) {
    return { ok: false, statusText: 'URL vazia', durationMs: 0 };
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(url);
  } catch {
    return { ok: false, statusText: 'URL inválida', durationMs: 0 };
  }

  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    return { ok: false, statusText: 'Use http:// ou https://', durationMs: 0 };
  }

  const startedAt = performance.now();

  try {
    const init: RequestInit =
      method === 'POST'
        ? {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          }
        : { method: 'GET' };

    const response = await fetch(parsedUrl.toString(), init);
    const durationMs = Math.round(performance.now() - startedAt);

    if (!response.ok) {
      return {
        ok: false,
        statusText: `HTTP ${response.status}`,
        durationMs,
      };
    }

    return {
      ok: true,
      statusText: `HTTP ${response.status} OK`,
      durationMs,
    };
  } catch {
    // Retry with no-cors for endpoints that don't send Access-Control-Allow-Origin
    try {
      await fetch(parsedUrl.toString(), {
        method,
        mode: 'no-cors',
        ...(method === 'POST'
          ? {
              headers: { 'Content-Type': 'text/plain' },
              body: JSON.stringify(payload),
            }
          : {}),
      });
      const durationMs = Math.round(performance.now() - startedAt);
      return {
        ok: true,
        statusText: 'Enviado (no-cors)',
        durationMs,
      };
    } catch (err) {
      const durationMs = Math.round(performance.now() - startedAt);
      return {
        ok: false,
        statusText: err instanceof Error ? err.message : 'Falha de rede',
        durationMs,
      };
    }
  }
}
