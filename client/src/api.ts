// One small helper for talking to the server. Errors come back as plain messages to show the person.
export async function api<T = any>(method: string, path: string, body?: any, headers: Record<string, string> = {}): Promise<T> {
  const res = await fetch(path, { method, credentials: 'same-origin', headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
  let data: any = null;
  try { data = await res.json(); } catch {}
  if (!res.ok) { const e: any = new Error(data?.error || 'Something went wrong. Try again.'); e.status = res.status; throw e; }
  return data as T;
}
export const get = <T = any>(p: string, h?: Record<string, string>) => api<T>('GET', p, undefined, h);
export const post = <T = any>(p: string, b: any = {}, h?: Record<string, string>) => api<T>('POST', p, b, h);
export const patch = <T = any>(p: string, b: any) => api<T>('PATCH', p, b);
export const del = <T = any>(p: string) => api<T>('DELETE', p);

/* also: other live messages to listen for, by name. */
/* Calls fn whenever the server says something changed, and every 20 seconds as a fallback for poor signal. */
export function live(url: string, fn: () => void, also: Record<string, (data: any) => void> = {}) {
  let es: EventSource | null = null, timer: any, stopped = false, soon: any;
  const kick = () => { clearTimeout(soon); soon = setTimeout(fn, 60); };
  const open = () => { if (stopped) return; try { es = new EventSource(url); es.addEventListener('changed', kick); es.addEventListener('hello', kick); for (const [what, then] of Object.entries(also)) es.addEventListener(what, (e: any) => { try { then(JSON.parse(e.data)); } catch { /* skip a mangled one */ } }); } catch {} };
  open(); timer = setInterval(fn, 20000);
  const vis = () => { if (document.visibilityState === 'visible') fn(); };
  document.addEventListener('visibilitychange', vis);
  return () => { stopped = true; es?.close(); clearInterval(timer); clearTimeout(soon); document.removeEventListener('visibilitychange', vis); };
}
export const store = {
  get(k: string) { try { return localStorage.getItem(k) || ''; } catch { return ''; } },
  set(k: string, v: string) { try { localStorage.setItem(k, v); } catch {} },
};
export const ordinal = (n: number) => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
