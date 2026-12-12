import { api, type IndexInfo } from '../lib/api';
import { formatBytes, formatCount } from '../lib/format';
import { useAsync } from '../lib/useAsync';
import { ErrorNotice, Notice } from './Notice';

function keyLabel(direction: number | string): string {
  if (direction === 1) return 'asc';
  if (direction === -1) return 'desc';
  return String(direction);
}

/** The options of an index that change how it behaves. */
function properties(index: IndexInfo): Array<{ label: string; detail?: string }> {
  const list: Array<{ label: string; detail?: string }> = [];
  if (index.unique) list.push({ label: 'unique' });
  if (index.sparse) list.push({ label: 'sparse' });
  if (index.hidden) list.push({ label: 'hidden' });
  if (typeof index.expireAfterSeconds === 'number') {
    list.push({ label: `TTL ${formatCount(index.expireAfterSeconds)}s`, detail: 'Documents expire this long after the indexed date' });
  }
  if (index.partialFilterExpression) {
    list.push({ label: 'partial', detail: JSON.stringify(index.partialFilterExpression) });
  }
  return list;
}

export function IndexesPanel({ collection }: { collection: string }) {
  const info = useAsync((signal) => api.info(collection, signal), collection);

  if (info.error) {
    return (
      <div className="page-body">
        <ErrorNotice error={info.error} onRetry={info.reload} />
      </div>
    );
  }
  if (!info.data) {
    return (
      <div className="page-body">
        <Notice title="Loading…" />
      </div>
    );
  }

  const { stats, indexes, type } = info.data;
  return (
    <div className="page-body">
      {stats && (
        <dl className="stats">
          <div className="stat">
            <dt>Documents</dt>
            <dd>{formatCount(stats.count)}</dd>
          </div>
          <div className="stat">
            <dt>Data size</dt>
            <dd>{formatBytes(stats.size)}</dd>
          </div>
          <div className="stat">
            <dt>Average document</dt>
            <dd>{formatBytes(stats.avgObjSize)}</dd>
          </div>
          <div className="stat">
            <dt>Size on disk</dt>
            <dd>{formatBytes(stats.storageSize)}</dd>
          </div>
          <div className="stat">
            <dt>Index size</dt>
            <dd>{formatBytes(stats.totalIndexSize)}</dd>
          </div>
        </dl>
      )}

      <h2 className="section-title">Indexes</h2>
      {indexes.length === 0 ? (
        <Notice title={type === 'view' ? 'A view has no indexes of its own' : 'No indexes'} />
      ) : (
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Keys</th>
                <th>Properties</th>
              </tr>
            </thead>
            <tbody>
              {indexes.map((index) => (
                <tr key={index.name}>
                  <td>{index.name}</td>
                  <td>
                    <span className="chips">
                      {Object.entries(index.key).map(([field, direction]) => (
                        <span key={field} className="chip">
                          {field} <span className="chip-detail">{keyLabel(direction)}</span>
                        </span>
                      ))}
                    </span>
                  </td>
                  <td>
                    <span className="chips">
                      {properties(index).map((property) => (
                        <span key={property.label} className="badge" title={property.detail}>
                          {property.label}
                        </span>
                      ))}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
