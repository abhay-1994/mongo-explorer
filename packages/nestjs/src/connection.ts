import type { INestApplication } from '@nestjs/common';
import { type BsonLike, type DatabaseResolver, type DbLike, ExplorerError, type ResolvedDatabase, unavailable } from '@mongo-explorer/core';
import { findProvider } from './find-provider.js';
import type { MongoExplorerConnection, MongoExplorerOptions } from './options.js';

// The token @nestjs/mongoose registers its connection under (its getConnectionToken()).
const DEFAULT_MONGOOSE_CONNECTION = 'DatabaseConnection';
const mongooseConnectionToken = (name?: string) =>
  name && name !== DEFAULT_MONGOOSE_CONNECTION ? `${name}Connection` : DEFAULT_MONGOOSE_CONNECTION;

const isDb = (value: any): value is DbLike =>
  typeof value?.collection === 'function' && typeof value?.listCollections === 'function';

/**
 * Accepts a Mongoose connection, a MongoClient or a Db and returns the Db.
 * `bson` is set when the source carries the BSON module of its own driver.
 */
export function unwrapConnection(source: MongoExplorerConnection): { db: DbLike; bson?: BsonLike } {
  const candidate = source as any;

  // MongoClient: db() returns its default database.
  if (typeof candidate?.db === 'function') {
    return { db: candidate.db() };
  }
  // Mongoose connection: `db` is the native Db and is unset until the connection opens.
  if (typeof candidate?.readyState === 'number') {
    if (!isDb(candidate.db)) throw unavailable('The MongoDB connection is not open yet.');
    // Mongoose can ship its own copy of the driver, so use the BSON module it was built with.
    const bson = candidate.base?.mongo?.BSON;
    return { db: candidate.db, bson: bson?.EJSON ? bson : undefined };
  }
  if (isDb(candidate)) {
    return { db: candidate };
  }
  throw new Error(
    'Mongo Explorer: `connection` must be a Mongoose Connection, a MongoClient or a Db (or a function returning one).',
  );
}

const misconfigured = (message: string) => new ExplorerError(500, 'misconfigured', `Mongo Explorer: ${message}`);

let driver: Promise<typeof import('mongodb')> | undefined;

/**
 * The `mongodb` package installed in the application. Loaded on first use
 * only: an application that hands over a Mongoose connection never needs it.
 */
function loadDriver(): Promise<typeof import('mongodb')> {
  driver ??= import('mongodb').catch(() => {
    driver = undefined;
    throw misconfigured(
      'the "mongodb" package could not be loaded. Add it to the dependencies of the application, ' +
        'or pass the Mongoose connection instead of a MongoClient or Db.',
    );
  });
  return driver;
}

async function toDatabase(source: MongoExplorerConnection): Promise<ResolvedDatabase> {
  const { db, bson } = unwrapConnection(source);
  if (bson) return { db, bson };

  const { BSON, Db } = await loadDriver();
  // BSON values are only accepted by the driver copy that created them, so the Db must come from
  // the very `mongodb` module loaded here. It does not when, say, Mongoose brings its own copy.
  if (!(db instanceof Db)) {
    throw misconfigured(
      'the given MongoClient or Db was created by a different copy of the "mongodb" package than the one ' +
        'installed for the application. If it comes from Mongoose, pass the Mongoose connection itself.',
    );
  }
  return { db, bson: BSON };
}

/**
 * Builds the function that yields the database for each request. A missing
 * or unusable connection is reported right away, at setup time, rather than
 * on first use.
 */
export function createDatabaseResolver(
  app: INestApplication,
  options: Pick<MongoExplorerOptions, 'connection' | 'connectionName'>,
): DatabaseResolver {
  const { connection } = options;

  if (typeof connection === 'function') {
    let pending: Promise<MongoExplorerConnection> | undefined;
    return async () => {
      pending ??= Promise.resolve(connection()).catch((err) => {
        pending = undefined;
        throw err;
      });
      return toDatabase(await pending);
    };
  }

  if (connection) {
    try {
      unwrapConnection(connection);
    } catch (err) {
      // A Mongoose connection that is still opening is fine; anything else is a wrong argument.
      if (!(err instanceof ExplorerError)) throw err;
    }
    return () => toDatabase(connection);
  }

  const token = mongooseConnectionToken(options.connectionName);
  const mongooseConnection = findProvider<MongoExplorerConnection>(app, token);
  if (!mongooseConnection) {
    throw new Error(
      `Mongo Explorer: no MongoDB connection found (looked for the @nestjs/mongoose provider "${token}"). ` +
        'Import MongooseModule.forRoot() in the application, or pass `connection` to MongoExplorerModule.setup().',
    );
  }
  return () => toDatabase(mongooseConnection);
}
