import { Storage } from './components/Storage';
import { useEffect, useMemo } from 'react';
import { CollectionView } from './components/CollectionView';
import { ErrorNotice, Notice } from './components/Notice';
import { Overview } from './components/Overview';
import { Sidebar } from './components/Sidebar';
import { api } from './lib/api';
import { useRoute } from './lib/route';
import { useAsync } from './lib/useAsync';

export function App() {
  const [route, navigate] = useRoute();
  const meta = useAsync((signal) => api.meta(signal), 'meta');
  const catalog = useAsync(async (signal) => (await api.collections(signal)).collections, 'collections');

  const storage = useAsync((signal) => api.storage(signal), 'storage');
  const data = useMemo(() => {
    const sizes = new Map(storage.data?.collections.map(({ name, size }) => [name, size]));
    return catalog.data?.map((collection) => ({ ...collection, size: sizes.get(collection.name) }));
  }, [catalog.data, storage.data]);
  const collections = {
    ...catalog,
    data,
    reload: () => {
      catalog.reload();
      storage.reload();
    },
  };

  const pageName = route.name === 'collection' ? route.collection : meta.data?.database;
  useEffect(() => {
    document.title = pageName ? `${pageName} · Mongo Explorer` : 'Mongo Explorer';
  }, [pageName]);

  if (meta.error) {
    return (
      <div className="app-message">
        <ErrorNotice error={meta.error} onRetry={meta.reload} />
      </div>
    );
  }
  if (!meta.data) {
    return (
      <div className="app-message">
        <Notice title="Connecting…" />
      </div>
    );
  }

  return (
    <div className="app">
      <Sidebar meta={meta.data} collections={collections} route={route} />
      <main className="main">
        {route.name === 'storage' ? (
          <Storage database={meta.data.database} storage={storage} onRefresh={collections.reload} />
        ) : route.name === 'home' ? (
          <Overview meta={meta.data} collections={collections} />
        ) : (
          // Keyed by collection so that nothing of one collection lingers while the next one loads.
          <CollectionView
            key={route.collection}
            route={route}
            navigate={navigate}
            meta={meta.data}
            collections={collections.data}
          />
        )}
      </main>
    </div>
  );
}
