import type { BsonLike } from './query.js';

interface CursorLike {
  toArray(): Promise<any[]>;
}

/**
 * The part of the driver's `Collection` the explorer uses. The driver's own
 * types are deliberately not referenced, so that whichever driver version an
 * application has satisfies these.
 */
export interface CollectionLike {
  find(filter: object, options?: object): CursorLike;
  findOne(filter: object, options?: object): Promise<any>;
  countDocuments(filter: object, options?: object): Promise<number>;
  estimatedDocumentCount(options?: object): Promise<number>;
  indexes(options?: object): Promise<any[]>;
  aggregate(pipeline: object[], options?: object): CursorLike;
}

/** The part of the driver's `Db` the explorer uses. */
export interface DbLike {
  databaseName: string;
  collection(name: string): CollectionLike;
  listCollections(filter?: object, options?: object): CursorLike;
}

export interface ResolvedDatabase {
  db: DbLike;
  /** The BSON module of the driver that owns `db`, so parsed values match its version. */
  bson: BsonLike;
}

/** Yields the database for a request. Called once per request, so it may reconnect or fail late. */
export type DatabaseResolver = () => Promise<ResolvedDatabase>;
