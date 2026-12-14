// The one way the app talks to the server: JSON in, JSON out, errors carry the server's message.

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

type Method = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";

export async function api<T = unknown>(path: string, opts: { method?: Method; body?: unknown; /** finish even if the page is closing */ keepalive?: boolean } = {}): Promise<T> {
  const r = await fetch("/api" + path, {
    method: opts.method || "GET",
    keepalive: opts.keepalive,
    headers: { "content-type": "application/json", ...(/\/(review|comments|reaction|view)$/.test(path) ? { "x-moody-review": "1" } : {}) },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  if (!r.ok) {
    const err = (await r.json().catch(() => ({}))) as { error?: string };
    throw new ApiError(err.error || r.statusText, r.status);
  }
  return r.json() as Promise<T>;
}

export const thumbUrl = (id: string) => `/thumb/${id}`;
export const fileUrl = (id: string) => `/file/${id}`;
