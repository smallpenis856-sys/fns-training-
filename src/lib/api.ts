import supabase from './supabase';

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function authHeaders(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function parse(res: Response) {
  const text = await res.text();
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

const inFlightGets = new Map<string, Promise<unknown>>();

export function apiGet<T>(path: string): Promise<T> {
  const existing = inFlightGets.get(path);
  if (existing) return existing as Promise<T>;
  const promise = (async (): Promise<T> => {
    const res = await fetch(path, { headers: await authHeaders() });
    const json = await parse(res);
    if (!res.ok) {
      throw new ApiError(json?.error || `Could not load (${res.status})`, res.status);
    }
    return json as T;
  })();
  inFlightGets.set(path, promise);
  // No stale caching: the entry is dropped as soon as the request settles,
  // so only truly concurrent identical GETs share one network request.
  promise.then(
    () => inFlightGets.delete(path),
    () => inFlightGets.delete(path),
  );
  return promise;
}

export async function apiSend<T>(
  path: string,
  method: 'POST' | 'PUT' | 'DELETE',
  body?: unknown
): Promise<T> {
  const res = await fetch(path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await parse(res);
  if (!res.ok) {
    throw new ApiError(json?.error || `Request failed (${res.status})`, res.status);
  }
  return json as T;
}
