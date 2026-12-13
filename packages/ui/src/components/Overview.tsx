import type { CollectionSummary, Meta } from '../lib/api';
import { formatBytes, formatCount, plural } from '../lib/format';
import { buildHash, collectionRoute } from '../lib/route';
import type { AsyncState } from '../lib/useAsync';
import { ErrorNotice, Notice } from './Notice';

/** The landing view: every visible collection of the database with its size. */
export function Overview({ meta, collections }: { meta: Meta; collections: AsyncState<CollectionSummary[]> }) {
  const list = collections.data;
  const documents = list?.reduce((total, collection) => total + (collection.count ?? 0), 0) ?? 0;

  return (
    <div className="page">
      <header className="page-header">
        <div className="page-title-row">
          <h1 className="page-title">{meta.database}</h1>
        </div>
        {list && (
          <p className="page-subtitle">
            {plural(list.length, 'collection')} · about {plural(documents, 'document')}
          </p>
        )}
      </header>

      <div className="page-body">
        {collections.error && <ErrorNotice error={collections.error} onRetry={collections.reload} />}
        {!collections.error && !list && <Notice title="Loading collections…" />}
        {list?.length === 0 && (
          <Notice title="No collections to show">
            <p className="notice-detail">This database is empty, or every collection is hidden by the explorer settings.</p>
          </Notice>
        )}
        {list && list.length > 0 && (
          <div className="table-scroll">
            <table className="data-table overview-table">
              <thead>
                <tr>
                  <th>Collection</th>
                  <th>Type</th>
                  <th className="is-numeric">Documents</th>
                  <th className="is-numeric">Storage</th>
                </tr>
              </thead>
              <tbody>
                {list.map((collection) => (
                  <tr key={collection.name}>
                    <td>
                      <a className="table-link" href={buildHash(collectionRoute(collection.name))}>
                        {collection.name}
                      </a>
                    </td>
                    <td className="is-muted">{collection.type}</td>
                    <td className="is-numeric">{collection.count === null ? '–' : formatCount(collection.count)}</td>
                    <td className="is-numeric">
                      {collection.size ? (
                        <a className="table-link" href={buildHash({ name: 'storage' })}
                          title={`${formatCount(collection.size.total)} bytes · Open Storage`}>
                          {formatBytes(collection.size.total)}
                        </a>
                      ) : '–'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
