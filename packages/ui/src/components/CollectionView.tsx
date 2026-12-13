import type { CollectionSummary, Meta } from '../lib/api';
import { formatBytes, formatCount, plural } from '../lib/format';
import { buildHash, type CollectionRoute, type Navigate } from '../lib/route';
import { DocumentsPanel } from './DocumentsPanel';
import { IndexesPanel } from './IndexesPanel';
import { Notice } from './Notice';

interface CollectionViewProps {
  route: CollectionRoute;
  navigate: Navigate;
  meta: Meta;
  /** Undefined while the collection list is loading. */
  collections: CollectionSummary[] | undefined;
}

export function CollectionView({ route, navigate, meta, collections }: CollectionViewProps) {
  const summary = collections?.find((collection) => collection.name === route.collection);
  const missing = collections !== undefined && summary === undefined;

  return (
    <div className="page">
      <header className={`page-header${missing ? '' : ' has-tabs'}`}>
        <div className="page-title-row">
          <h1 className="page-title">{route.collection}</h1>
          {summary && summary.type !== 'collection' && <span className="badge">{summary.type}</span>}
          {summary && summary.count !== null && <span className="page-count">about {plural(summary.count, 'document')}</span>}
          {summary?.size && (
            <a className="page-count table-size" href={buildHash({ name: 'storage' })}
              title={`${formatCount(summary.size.total)} bytes including indexes · Open Storage`}>
              {formatBytes(summary.size.total)}
            </a>
          )}
        </div>
        {!missing && (
          <nav className="tabs" aria-label="Collection sections">
            <a
              className={`tab${route.tab === 'documents' ? ' is-active' : ''}`}
              href={buildHash({ ...route, tab: 'documents' })}
              aria-current={route.tab === 'documents' ? 'page' : undefined}
            >
              Documents
            </a>
            <a
              className={`tab${route.tab === 'indexes' ? ' is-active' : ''}`}
              href={buildHash({ ...route, tab: 'indexes', doc: null })}
              aria-current={route.tab === 'indexes' ? 'page' : undefined}
            >
              Indexes
            </a>
          </nav>
        )}
      </header>

      {missing ? (
        <div className="page-body">
          <Notice title={`No collection named "${route.collection}"`}>
            <p className="notice-detail">It does not exist in this database, or the explorer is set up to hide it.</p>
            <a className="button" href={buildHash({ name: 'home' })}>
              All collections
            </a>
          </Notice>
        </div>
      ) : route.tab === 'indexes' ? (
        <IndexesPanel collection={route.collection} />
      ) : (
        <DocumentsPanel route={route} navigate={navigate} meta={meta} />
      )}
    </div>
  );
}
