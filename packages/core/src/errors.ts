/** An error with an HTTP status that is safe to show to the person using the explorer. */
export class ExplorerError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ExplorerError';
  }
}

export const badRequest = (message: string) => new ExplorerError(400, 'bad_request', message);
export const notFound = (message: string) => new ExplorerError(404, 'not_found', message);
export const unavailable = (message: string) => new ExplorerError(503, 'unavailable', message);

const errorMessage = (err: unknown) => (err instanceof Error ? err.message : String(err));

function errorName(err: unknown): string {
  return typeof err === 'object' && err !== null && 'name' in err ? String(err.name) : '';
}

export function isTimeoutError(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) return false;
  const { code, codeName } = err as { code?: unknown; codeName?: unknown };
  return code === 50 || codeName === 'MaxTimeMSExpired';
}

/**
 * Maps anything thrown while serving a request to an ExplorerError. Returns
 * undefined for errors that should be logged and reported as a generic 500.
 */
export function toExplorerError(err: unknown, queryTimeoutMs: number): ExplorerError | undefined {
  if (err instanceof ExplorerError) return err;
  if (isTimeoutError(err)) {
    return new ExplorerError(
      504,
      'query_timeout',
      `The query took longer than the ${queryTimeoutMs}ms limit. Narrow the filter or sort on an indexed field.`,
    );
  }
  const name = errorName(err);
  if (name === 'MongoServerError') {
    const { code } = err as { code?: unknown };
    if (code === 13) {
      return new ExplorerError(403, 'forbidden', 'The database user is not allowed to run this operation.');
    }
    // What is left is the server rejecting the query itself: unknown operators, bad values and the like.
    return badRequest(errorMessage(err));
  }
  if (/^Mongo(Network|ServerSelection|NotConnected|Topology|PoolClosed)/.test(name)) {
    return unavailable('The database is not reachable right now.');
  }
  return undefined;
}
