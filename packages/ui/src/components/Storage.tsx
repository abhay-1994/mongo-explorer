import { useState } from 'react';
import type { StorageReport, CollectionSize } from '../lib/api';
import { formatBytes, formatCount, plural } from '../lib/format';
import { buildHash, collectionRoute } from '../lib/route';
import type { AsyncState } from '../lib/useAsync';
import { ErrorNotice, Notice } from './Notice';
import { Icon } from './Icon';
import './storage.css';

type Row = CollectionSize & { name: string };

const columns: { key: keyof Row; label: string }[] = [
  { key: 'name', label: 'Collection' },
  { key: 'data', label: 'Uncompressed' },
  { key: 'allocated', label: 'Allocated data' },
  { key: 'indexes', label: 'Indexes' },
  { key: 'total', label: 'Total size' },
];

interface StorageProps {
  database: string;
  storage: AsyncState<StorageReport>;
  onRefresh: () => void;
}

export function Storage({ database, storage, onRefresh }: StorageProps) {
  const [bytes, setBytes] = useState(false);
  const [sort, setSort] = useState<{ key: keyof Row; asc: boolean }>({ key: 'total', asc: false });
  const { data, error, loading } = storage;
  const size = (n: number) => (bytes ? formatCount(n) + ' B' : formatBytes(n));
  const rows = data?.collections.flatMap(({ name, size }) => (size ? [{ name, ...size }] : [])) ?? [];
  const missing = data?.collections.filter(({ size }) => !size).map(({ name }) => name) ?? [];
  const sum = (key: keyof CollectionSize) => rows.reduce((n, row) => n + row[key], 0);
  const total = sum('total');
  const percent = (n: number) => (total ? (100 * n) / total : 0);
  const parts = [
    { name: 'Allocated data', bytes: sum('allocated'), color: 'var(--accent-fill)' },
    { name: 'Indexes', bytes: sum('indexes'), color: 'var(--c-string)' },
  ];
  rows.sort((a, b) => {
    const diff = sort.key === 'name' ? a.name.localeCompare(b.name) : a[sort.key] - b[sort.key];
    return sort.asc ? diff : -diff;
  });

  return (
    <div className="page storage">
      <header className="page-header storage-header">
        <div>
          <h1 className="page-title">Storage</h1>
          <p className="page-subtitle">
            {database}
            {data && <> · {plural(rows.length, 'collection')} measured</>}
          </p>
        </div>
        <div className="storage-controls">
          <button type="button" className="button" aria-pressed={bytes} onClick={() => setBytes(!bytes)}>
            {bytes ? 'Auto units' : 'Show bytes'}
          </button>
          <button
            type="button"
            className="icon-button"
            disabled={loading}
            onClick={onRefresh}
            title="Refresh storage"
            aria-label="Refresh storage"
          >
            <Icon name="refresh" />
          </button>
        </div>
      </header>
      <div className="page-body">
        {loading && (
          <p className="page-subtitle" role="status">
            Measuring storage…
          </p>
        )}
        {error && !loading && <ErrorNotice error={error} onRetry={onRefresh} />}
        {data && !data.collections.length && <Notice title="No visible collections with storage" />}
        {missing.length > 0 && (
          <p className="storage-note" role="status">
            Storage unavailable for {missing.join(', ')}. Totals exclude these collections.
          </p>
        )}
        {data && rows.length > 0 && (
          <>
            <div className="storage-total">
              <strong title={formatCount(total) + ' bytes'}>{size(total)}</strong> Total allocated
            </div>
            <div className="storage-bar" aria-hidden="true">
              {parts.map((part) => (
                <span
                  key={part.name}
                  style={{ width: percent(part.bytes) + '%', background: part.color }}
                  title={part.name + ' · ' + formatCount(part.bytes) + ' bytes'}
                />
              ))}
            </div>
            <dl className="storage-legend">
              {parts.map((part) => (
                <div key={part.name}>
                  <dt>
                    <i style={{ background: part.color }} />
                    {part.name}
                  </dt>
                  <dd title={formatCount(part.bytes) + ' bytes'}>{size(part.bytes)}</dd>
                </div>
              ))}
            </dl>
            <h2 className="section-title">Storage by collection</h2>
            <div className="table-scroll">
              <table className="data-table storage-table">
                <thead>
                  <tr>
                    {columns.map(({ key, label }) => (
                      <th
                        key={key}
                        className={key === 'name' ? '' : 'is-numeric'}
                        aria-sort={sort.key === key ? (sort.asc ? 'ascending' : 'descending') : undefined}
                      >
                        <button onClick={() => setSort({ key, asc: sort.key === key ? !sort.asc : key === 'name' })}>
                          {label} {sort.key === key && <Icon name={sort.asc ? 'arrowUp' : 'arrowDown'} size={12} />}
                        </button>
                      </th>
                    ))}
                    <th>Share of total</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((t) => (
                    <tr key={t.name}>
                      <td>
                        <a className="table-link" href={buildHash(collectionRoute(t.name))}>
                          {t.name}
                        </a>
                      </td>
                      {[t.data, t.allocated, t.indexes, t.total].map((value, i) => (
                        <td key={i} className="is-numeric" title={formatCount(value) + ' bytes'}>
                          {size(value)}
                        </td>
                      ))}
                      <td>
                        <div className="storage-share">
                          <div className="storage-bar" aria-hidden="true">
                            <span style={{ width: percent(t.allocated) + '%', background: 'var(--accent-fill)' }} />
                            <span style={{ width: percent(t.indexes) + '%', background: 'var(--c-string)' }} />
                          </div>
                          {percent(t.total) < 0.1 && t.total > 0 ? '<0.1' : percent(t.total).toFixed(1)}%
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="storage-note">
              <p>
                Total size includes allocated data space and indexes for measured collections. Views have no storage of
                their own.
              </p>
              <p>
                Uncompressed size is the size of the documents before compression. Allocated data space can include
                space MongoDB can reuse.
              </p>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
