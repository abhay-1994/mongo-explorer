import { useEffect } from 'react';
import { api } from '../lib/api';
import { describe, type JsonObject, toClipboardJson } from '../lib/ejson';
import { useAsync } from '../lib/useAsync';
import { CopyButton } from './CopyButton';
import { Icon } from './Icon';
import { ErrorNotice, Notice } from './Notice';
import { JsonTree } from './Value';

interface DocumentDrawerProps {
  collection: string;
  /** `_id` as Extended JSON text; null for a document without one, which cannot be linked to. */
  id: string | null;
  /** The document when the current page already holds it. */
  loaded: JsonObject | undefined;
  onClose: () => void;
}

/** One document in full, beside the result list. */
export function DocumentDrawer({ collection, id, loaded, onClose }: DocumentDrawerProps) {
  // A linked document may sit on another page, or behind a filter that no longer matches it.
  const fetched = useAsync(
    async (signal) => (loaded || id === null ? undefined : (await api.document(collection, id, signal)).document),
    loaded || id === null ? 'loaded' : `${collection}:${id}`,
  );
  const document = loaded ?? fetched.data;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const idText = document && '_id' in document ? describe(document._id!).compact : null;

  return (
    <aside className="drawer" role="dialog" aria-label="Document">
      <header className="drawer-header">
        <div className="drawer-title">
          <span className="drawer-eyebrow">Document</span>
          {idText && <span className="drawer-id">{idText}</span>}
        </div>
        <button type="button" className="icon-button" onClick={onClose} title="Close (Esc)" aria-label="Close">
          <Icon name="close" />
        </button>
      </header>

      {document && (
        <div className="drawer-actions">
          <CopyButton label="Copy JSON" text={() => toClipboardJson(document)} />
          {id !== null && <CopyButton label="Copy link" icon="link" text={() => window.location.href} />}
        </div>
      )}

      <div className="drawer-body">
        {document ? (
          <JsonTree value={document} expandDepth={2} />
        ) : fetched.error ? (
          <ErrorNotice error={fetched.error} onRetry={fetched.reload} />
        ) : (
          <Notice title="Loading document…" />
        )}
      </div>
    </aside>
  );
}
