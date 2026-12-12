import type { CanActivate, Type } from '@nestjs/common';

/**
 * Where the explorer reads from: a Mongoose `Connection`, a native driver `Db`
 * or a native `MongoClient` (its default database is used). Typed loosely so
 * that the driver version of the application never has to match ours.
 */
export type MongoExplorerConnection = object;

export type MongoExplorerConnectionFactory = () => MongoExplorerConnection | Promise<MongoExplorerConnection>;

/**
 * Decides whether a request may use the explorer. Return false to reject it
 * with a 403, or write your own response (a redirect, a Basic auth challenge)
 * and return false.
 */
export type MongoExplorerGuardFn = (request: any, response: any) => boolean | Promise<boolean>;

export type MongoExplorerGuard = MongoExplorerGuardFn | CanActivate | Type<CanActivate>;

export interface MongoExplorerOptions {
  /**
   * The connection to browse. When omitted, the connection registered by
   * `MongooseModule.forRoot()` from `@nestjs/mongoose` is used.
   */
  connection?: MongoExplorerConnection | MongoExplorerConnectionFactory;

  /** Name of the `@nestjs/mongoose` connection to use when `connection` is omitted. */
  connectionName?: string;

  /**
   * The explorer is not mounted when `NODE_ENV` is `production` unless this is
   * true. Combine it with `guard`.
   */
  allowInProduction?: boolean;

  /**
   * Protects the UI and its API. A function, a Nest guard instance, or a Nest
   * guard class that is a provider in the application. The browser calls the
   * API with plain same-origin requests, so the guard has to rely on something
   * a browser sends by itself: a session cookie, Basic auth, the client IP.
   */
  guard?: MongoExplorerGuard;

  /** Only these collections are shown. Strings match the full name. */
  includeCollections?: Array<string | RegExp>;

  /** These collections are hidden, on top of `system.*` collections. */
  excludeCollections?: Array<string | RegExp>;

  /**
   * Field paths whose values are never sent to the browser, in every
   * collection: `'passwordHash'`, `'profile.ssn'`. Paths start at the document
   * root and pass through arrays. Filtering and sorting on these fields is
   * rejected as well, so their values cannot be probed.
   */
  redactFields?: string[];

  /** Largest page a client may request. Default 100. */
  maxPageSize?: number;

  /** Time limit applied to each database operation, in milliseconds. Default 5000. */
  queryTimeoutMs?: number;

  /** @internal Directory holding a built UI, for tests. */
  assetsPath?: string;
}
