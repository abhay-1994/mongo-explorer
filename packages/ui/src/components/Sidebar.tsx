import { useState } from 'react';
// The mango emoji of OpenMoji (openmoji.org), licensed CC BY-SA 4.0.
import mango from '../assets/mango.svg';
import type { CollectionSummary, Meta } from '../lib/api';
import { formatCompact, formatCount } from '../lib/format';
import { buildHash, collectionRoute, type Route } from '../lib/route';
import type { AsyncState } from '../lib/useAsync';
import { Icon } from './Icon';
import { SettingsMenu } from './SettingsMenu';

interface SidebarProps {
  meta: Meta;
  collections: AsyncState<CollectionSummary[]>;
  route: Route;
}

export function Sidebar({ meta, collections, route }: SidebarProps) {
  const [search, setSearch] = useState('');
  const all = collections.data ?? [];
  const needle = search.trim().toLowerCase();
  const shown = needle ? all.filter((collection) => collection.name.toLowerCase().includes(needle)) : all;
  const current = route.name === 'collection' ? route.collection : null;

  return (
    <aside className="sidebar">
      <div className="sidebar-top">
        <a className="brand" href={buildHash({ name: 'home' })}>
          <img className="brand-mark" src={mango} alt="" />
          Mongo Explorer
        </a>
      </div>

      <a className="sidebar-database" href={buildHash({ name: 'home' })} title={`Database ${meta.database}`}>
        <Icon name="database" />
        <span className="sidebar-database-name">{meta.database}</span>
      </a>

      <div className="sidebar-search">
        <Icon name="search" />
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Find a collection"
          aria-label="Find a collection"
          spellCheck={false}
        />
        <button
          type="button"
          className="icon-button"
          onClick={collections.reload}
          title="Reload collections"
          aria-label="Reload collections"
        >
          <Icon name="refresh" />
        </button>
      </div>

      <nav className="sidebar-list" aria-label="Collections">
        {collections.error && <p className="sidebar-empty">Could not load collections: {collections.error.message}</p>}
        {!collections.error && !collections.data && <p className="sidebar-empty">Loading…</p>}
        {collections.data && shown.length === 0 && (
          <p className="sidebar-empty">{needle ? `No collection matches "${search.trim()}".` : 'No collections.'}</p>
        )}
        {shown.map((collection) => (
          <a
            key={collection.name}
            className={`sidebar-item${collection.name === current ? ' is-active' : ''}`}
            href={buildHash(collectionRoute(collection.name))}
            aria-current={collection.name === current ? 'page' : undefined}
            title={collection.name}
          >
            <span className="sidebar-item-name">{collection.name}</span>
            {collection.type !== 'collection' && <span className="badge">{collection.type}</span>}
            {collection.count !== null && (
              <span className="sidebar-item-count" title={`About ${formatCount(collection.count)} documents`}>
                {formatCompact(collection.count)}
              </span>
            )}
          </a>
        ))}
      </nav>

      <SettingsMenu />
    </aside>
  );
}
