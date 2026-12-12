import { useMemo } from 'react';
import type { JsonObject } from '../lib/ejson';
import type { SortSpec } from '../lib/queryText';
import { Icon } from './Icon';
import { CellValue } from './Value';

interface DocumentTableProps {
  documents: JsonObject[];
  sort: SortSpec;
  /** Identity of each document, aligned with `documents`; null when it has no `_id`. */
  ids: Array<string | null>;
  openId: string | null;
  onSort: (field: string) => void;
  onOpen: (document: JsonObject) => void;
}

/** Top-level fields of the page, `_id` first, the rest in order of first appearance. */
function columnsOf(documents: JsonObject[]): string[] {
  const columns = new Set<string>();
  for (const document of documents) {
    for (const key of Object.keys(document)) columns.add(key);
  }
  const hadId = columns.delete('_id');
  return hadId ? ['_id', ...columns] : [...columns];
}

export function DocumentTable({ documents, sort, ids, openId, onSort, onOpen }: DocumentTableProps) {
  const columns = useMemo(() => columnsOf(documents), [documents]);

  return (
    <table className="data-table documents-table">
      <thead>
        <tr>
          {columns.map((column) => {
            const direction = sort[column];
            return (
              <th key={column} aria-sort={direction === 1 ? 'ascending' : direction === -1 ? 'descending' : undefined}>
                <button type="button" className="column-button" onClick={() => onSort(column)} title={`Sort by ${column}`}>
                  {column}
                  {direction !== undefined && <Icon name={direction === 1 ? 'arrowUp' : 'arrowDown'} size={12} />}
                </button>
              </th>
            );
          })}
        </tr>
      </thead>
      <tbody>
        {documents.map((document, index) => {
          const id = ids[index] ?? null;
          return (
            <tr
              key={`${index}:${id}`}
              className={id !== null && id === openId ? 'is-selected' : undefined}
              tabIndex={0}
              onClick={() => onOpen(document)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') onOpen(document);
              }}
            >
              {columns.map((column) => (
                <td key={column}>
                  <CellValue value={document[column]} />
                </td>
              ))}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
