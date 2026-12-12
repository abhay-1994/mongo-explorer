import type { ReactNode } from 'react';
import { ApiError } from '../lib/api';

/** A centered message for empty, loading and failed states. */
export function Notice({ title, children, tone = 'neutral' }: { title: string; children?: ReactNode; tone?: 'neutral' | 'error' }) {
  return (
    <div className={`notice notice-${tone}`} role={tone === 'error' ? 'alert' : undefined}>
      <p className="notice-title">{title}</p>
      {children && <div className="notice-body">{children}</div>}
    </div>
  );
}

function errorTitle(error: Error): string {
  if (!(error instanceof ApiError)) return 'Something went wrong';
  if (error.status === 400) return 'This query was not accepted';
  if (error.status === 401 || error.status === 403) return 'You do not have access';
  if (error.status === 404) return 'Not found';
  if (error.status === 504) return 'The query timed out';
  if (error.status === 0 || error.status === 503) return 'The database is not reachable';
  return 'Something went wrong';
}

export function ErrorNotice({ error, onRetry }: { error: Error; onRetry?: () => void }) {
  // Sending the same rejected query again cannot help.
  const retryable = !(error instanceof ApiError && error.status === 400);
  return (
    <Notice title={errorTitle(error)} tone="error">
      <p className="notice-detail">{error.message}</p>
      {onRetry && retryable && (
        <button type="button" className="button" onClick={onRetry}>
          Try again
        </button>
      )}
    </Notice>
  );
}
