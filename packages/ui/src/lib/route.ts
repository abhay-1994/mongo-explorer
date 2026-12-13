import { useCallback, useMemo, useSyncExternalStore } from 'react';

export type DocumentsView = 'table' | 'json';
export type CollectionTab = 'documents' | 'indexes';

export interface CollectionRoute {
  name: 'collection';
  collection: string;
  tab: CollectionTab;
  /** Filter and sort exactly as typed, so a reload restores the query boxes. */
  filter: string;
  sort: string;
  /** 1-based. */
  page: number;
  /** Null means the server default. */
  size: number | null;
  view: DocumentsView;
  /** `_id` of the open document as Extended JSON text. */
  doc: string | null;
}

export type Route = { name: 'home' } | { name: 'storage' } | CollectionRoute;

export const collectionRoute = (collection: string, overrides: Partial<CollectionRoute> = {}): CollectionRoute => ({
  name: 'collection',
  collection,
  tab: 'documents',
  filter: '',
  sort: '',
  page: 1,
  size: null,
  view: 'table',
  doc: null,
  ...overrides,
});

const positiveInteger = (text: string | null): number | null => {
  const value = Number(text);
  return text !== null && Number.isSafeInteger(value) && value >= 1 ? value : null;
};

/**
 * The whole view state lives in the URL hash, so any view can be shared as a
 * link: `#/c/users?filter={status:"active"}&page=2`. A hash route needs no
 * cooperation from the server, whatever path the explorer is mounted on.
 */
export function parseHash(hash: string): Route {
  const [path = '', search = ''] = hash.replace(/^#/, '').split(/\?(.*)/s);
  const segments = path.split('/').filter(Boolean);
  if (path === '/storage') return { name: 'storage' };
  if (segments[0] !== 'c' || segments[1] === undefined) return { name: 'home' };

  let collection: string;
  try {
    collection = decodeURIComponent(segments[1]);
  } catch {
    return { name: 'home' };
  }
  const params = new URLSearchParams(search);
  return collectionRoute(collection, {
    tab: params.get('tab') === 'indexes' ? 'indexes' : 'documents',
    filter: params.get('filter') ?? '',
    sort: params.get('sort') ?? '',
    page: positiveInteger(params.get('page')) ?? 1,
    size: positiveInteger(params.get('size')),
    view: params.get('view') === 'json' ? 'json' : 'table',
    doc: params.get('doc'),
  });
}

export function buildHash(route: Route): string {
  if (route.name === 'storage') return '#/storage';
  if (route.name === 'home') return '#/';
  const params = new URLSearchParams();
  if (route.tab !== 'documents') params.set('tab', route.tab);
  if (route.filter.trim()) params.set('filter', route.filter);
  if (route.sort.trim()) params.set('sort', route.sort);
  if (route.page > 1) params.set('page', String(route.page));
  if (route.size !== null) params.set('size', String(route.size));
  if (route.view !== 'table') params.set('view', route.view);
  if (route.doc !== null) params.set('doc', route.doc);
  const search = params.toString();
  return `#/c/${encodeURIComponent(route.collection)}${search ? `?${search}` : ''}`;
}

const subscribe = (onChange: () => void) => {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
};

export type Navigate = (route: Route, options?: { replace?: boolean }) => void;

export function useRoute(): [Route, Navigate] {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash);
  const route = useMemo(() => parseHash(hash), [hash]);
  const navigate = useCallback<Navigate>((next, options) => {
    const target = buildHash(next);
    if (options?.replace) {
      window.location.replace(`${window.location.pathname}${window.location.search}${target}`);
    } else {
      window.location.hash = target;
    }
  }, []);
  return [route, navigate];
}
