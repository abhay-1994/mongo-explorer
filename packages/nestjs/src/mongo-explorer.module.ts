import {
  createExplorerHandler,
  DEFAULT_MAX_PAGE_SIZE,
  DEFAULT_QUERY_TIMEOUT_MS,
  ExplorerService,
  normalizeRedactFields,
} from '@mongo-explorer/core';
import { distPath } from '@mongo-explorer/ui';
import { type INestApplication, Logger } from '@nestjs/common';
import { createDatabaseResolver } from './connection.js';
import { createGuardRunner } from './guard.js';
import type { MongoExplorerOptions } from './options.js';

/** `mongo-explorer`, `/mongo-explorer/` and `//mongo-explorer` all become `/mongo-explorer`. */
export function normalizeMountPath(path: string): string {
  const segments = String(path).split('/').filter(Boolean);
  if (segments.length === 0) {
    throw new Error('Mongo Explorer: the mount path must not be empty or "/", it would take over every route.');
  }
  return `/${segments.join('/')}`;
}

function positiveInteger(value: number | undefined, fallback: number, name: string): number {
  if (value === undefined) return fallback;
  if (!Number.isSafeInteger(value) || value < 1) throw new Error(`Mongo Explorer: \`${name}\` must be a positive integer.`);
  return value;
}

export class MongoExplorerModule {
  private static readonly logger = new Logger('MongoExplorer');

  /**
   * Mounts the Mongo Explorer UI and its read-only API below `path`. Call it
   * after `NestFactory.create()` and before `app.listen()`:
   *
   * ```ts
   * const app = await NestFactory.create(AppModule);
   * MongoExplorerModule.setup('mongo-explorer', app);
   * await app.listen(3000); // http://localhost:3000/mongo-explorer
   * ```
   */
  static setup(path: string, app: INestApplication, options: MongoExplorerOptions = {}): void {
    const mountPath = normalizeMountPath(path);

    const inProduction = process.env.NODE_ENV === 'production';
    if (inProduction && !options.allowInProduction) {
      this.logger.warn(
        `Not mounted at ${mountPath}: NODE_ENV is "production". Pass allowInProduction: true, with a guard, to enable it.`,
      );
      return;
    }

    const adapterType = app.getHttpAdapter().getType();
    if (adapterType !== 'express') {
      throw new Error(`Mongo Explorer: only the Express adapter is supported for now (this application uses "${adapterType}").`);
    }

    const queryTimeoutMs = positiveInteger(options.queryTimeoutMs, DEFAULT_QUERY_TIMEOUT_MS, 'queryTimeoutMs');
    const service = new ExplorerService(createDatabaseResolver(app, options), {
      includeCollections: options.includeCollections ?? [],
      excludeCollections: options.excludeCollections ?? [],
      redactPaths: normalizeRedactFields(options.redactFields),
      maxPageSize: positiveInteger(options.maxPageSize, DEFAULT_MAX_PAGE_SIZE, 'maxPageSize'),
      queryTimeoutMs,
    });

    app.use(
      mountPath,
      createExplorerHandler({
        service,
        guard: createGuardRunner(app, options.guard),
        assetsPath: options.assetsPath ?? distPath,
        queryTimeoutMs,
        logError: (message, err) => this.logger.error(message, err instanceof Error ? err.stack : String(err)),
      }),
    );

    if (inProduction && !options.guard) {
      this.logger.warn(`Mounted at ${mountPath} in production without a guard: anyone who can reach it can read the database.`);
    } else {
      this.logger.log(`Mounted at ${mountPath}`);
    }
  }
}
