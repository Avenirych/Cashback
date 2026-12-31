import { useLayoutEffect, useRef, useSyncExternalStore } from 'react';

export const RETURN_TTL_MS = 15 * 60 * 1000;
export function productIdentity(search: string): number | null {
  const match = /^\?product=([1-9][0-9]{0,15})$/.exec(search);
  if (!match) return null;
  const id = Number(match[1]);
  return Number.isSafeInteger(id) && String(id) === match[1] ? id : null;
}
/** Validate the entire destination, without URL normalization or recursive decoding. */
export function safeReturnPath(value: string | null): string | null {
  if (!value || value.length > 512 || /[^\x21-\x7e]|[%\\]/.test(value) || value.startsWith('//')) return null;
  const match = /^(\/[^?#]*)(\?[^#]*)?(#[A-Za-z0-9_-]+)?$/.exec(value);
  if (!match) return null;
  const [, path, search = '', fragment = ''] = match;
  if (path === '/shop') return !fragment && (!search || productIdentity(search) !== null) ? value : null;
  if (!['/forum', '/forum/reviews/new', '/bonuses'].includes(path) && !/^\/bonuses\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*$/.test(path)) return null;
  if (search) {
    if (!/^\?[A-Za-z0-9_-]+=[A-Za-z0-9_.~-]*(?:&[A-Za-z0-9_-]+=[A-Za-z0-9_.~-]*)*$/.test(search)) return null;
    const keys = Array.from(new URLSearchParams(search).keys());
    if (new Set(keys).size !== keys.length || keys.some(key => /token|password|secret|next|redirect|url/i.test(key))) return null;
  }
  return value;
}

export function requestedAuthReturn(search: string): string | null {
  const values = new URLSearchParams(search).getAll('next');
  return values.length === 1 ? safeReturnPath(values[0]) : null;
}

type Session = { token?: string | null; user?: { id: number } | null; loading?: boolean };
type Intent = { path: string; expires: number; generation: number };
// No persistence: only a bounded public destination and expiry are retained. The
// existing auth identity is compared in memory, never serialized into an intent.
let intent: Intent | null = null;
let owner: Session = {};
let generation = 0;
let transition: false | 'pending' | 'confirmed' = false;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
const consumers = new Set<object>();
const same = (a: Session, b: Session) => a.token === b.token && a.user?.id === b.user?.id;
const snapshot = () => intent && Date.now() < intent.expires ? intent : null;
const notify = () => { if (intent) intent = {...intent}; listeners.forEach(fn => fn()); };
export function clearAuthReturn() {
  intent = null; owner = {}; transition = false; generation++;
  clearTimeout(timer); timer = undefined; notify();
}
function remember(path: string, session: Session) {
  if (snapshot()?.path === path && same(owner, session)) return;
  clearAuthReturn(); owner = session;
  intent = { path, expires: Date.now() + RETURN_TTL_MS, generation };
  timer = setTimeout(clearAuthReturn, RETURN_TTL_MS); notify();
}
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };

export function useAuthReturn(kind: 'login' | 'register' | 'verify', requested: string | null, session: Session) {
  const identity = useRef({});
  const initialized = useRef<string | null>(null);
  const current = useSyncExternalStore(subscribe, snapshot, snapshot);
  useLayoutEffect(() => {
    const consumer = identity.current; consumers.add(consumer);
    return () => { consumers.delete(consumer); void Promise.resolve().then(() => { if (!consumers.size) clearAuthReturn(); }); };
  }, []);
  useLayoutEffect(() => {
    if (session.loading) return;
    const key = kind + ':' + requested;
    if (initialized.current !== key) {
      initialized.current = key;
      if (kind !== 'verify') {
        const path = safeReturnPath(requested);
        if (path) remember(path, session); else clearAuthReturn();
      }
    }
    if (snapshot() && !same(owner, session)) {
      if (transition && session.user && (!owner.user || owner.user.id === session.user.id)) {
        owner = session;
        if (transition === 'confirmed') transition = false;
        notify();
      } else clearAuthReturn();
    }
  }, [kind, requested, session]);
  const begin = () => {
    const lease = snapshot();
    const before = owner;
    if (lease) { transition = 'pending'; notify(); }
    return (success = true) => {
      if (!lease) return true;
      if (snapshot()?.generation !== lease.generation || !consumers.has(identity.current)) return false;
      if (!success) {
        if (!same(before, owner)) clearAuthReturn();
        else { transition = false; notify(); }
        return false;
      }
      transition = same(before, owner) ? 'confirmed' : false;
      notify(); return true;
    };
  };
  const consume = () => {
    const path = snapshot()?.path;
    if (!same(owner, session)) { clearAuthReturn(); return null; }
    clearAuthReturn(); return path || null;
  };
  return { path: transition === 'pending' || !same(owner, session) ? null : current?.path || null, begin, consume };
}
