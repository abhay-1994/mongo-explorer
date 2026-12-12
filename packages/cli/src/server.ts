import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  createExplorerHandler,
  type DbLike,
  DEFAULT_MAX_PAGE_SIZE,
  DEFAULT_QUERY_TIMEOUT_MS,
  ExplorerService,
  normalizeRedactFields,
} from '@mongo-explorer/core';
import { distPath } from '@mongo-explorer/ui';
import { BSON, MongoClient } from 'mongodb';
import { type CliOptions, UsageError } from './args.js';

export interface RunningExplorer {
  /** Where to open the explorer in a browser. */
  url: string;
  database: string;
  /** True when other machines can reach the server. */
  exposed: boolean;
  close(): Promise<void>;
}

/** Something that went wrong while starting, with a message fit to print as is. */
export class StartError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StartError';
  }
}

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);

/** The database named in the path of a connection string, if any. */
export function databaseInUri(uri: string): string | undefined {
  const name = /^mongodb(?:\+srv)?:\/\/[^/?]+\/([^?]+)/.exec(uri)?.[1];
  if (!name) return undefined;
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
}

/** The servers of a connection string, without the credentials in front of them. */
export function hostsInUri(uri: string): string {
  return /^mongodb(?:\+srv)?:\/\/(?:[^@/?]*@)?([^/?]+)/.exec(uri)?.[1] ?? 'MongoDB';
}

/** The host name of a Host header: `localhost:8017` and `[::1]:8017` give `localhost` and `::1`. */
function hostnameOf(hostHeader: string | undefined): string {
  if (!hostHeader) return '';
  const bracketed = /^\[([^\]]+)\]/.exec(hostHeader);
  return (bracketed ? bracketed[1]! : hostHeader.replace(/:\d+$/, '')).toLowerCase();
}

async function chooseDatabase(client: MongoClient, options: CliOptions): Promise<string> {
  const name = options.database ?? databaseInUri(options.uri);
  if (name) return name;

  // Without a name the driver would silently browse "test". Say which databases there are instead.
  let names: string[] = [];
  try {
    const { databases } = await client.db().admin().listDatabases({ nameOnly: true });
    names = databases.map((database) => database.name).filter((candidate) => !['admin', 'config', 'local'].includes(candidate));
  } catch {
    // Not allowed to list them; the hint below still applies.
  }
  throw new UsageError(
    'Which database? Add its name to the connection string (mongodb://host/name) or pass --database.' +
      (names.length > 0 ? `\nDatabases on this server: ${names.join(', ')}` : ''),
  );
}

function listen(server: Server, port: number, host: string): Promise<void> {
  return new Promise((resolve, reject) => {
    server.once('error', (err: NodeJS.ErrnoException) => {
      if (err.code === 'EADDRINUSE') reject(new StartError(`Port ${port} is already in use. Pick another one with --port.`));
      else if (err.code === 'EACCES') reject(new StartError(`Not allowed to listen on port ${port}. Pick another one with --port.`));
      else if (err.code === 'EADDRNOTAVAIL' || err.code === 'ENOTFOUND') reject(new StartError(`Cannot listen on "${host}": it is not an address of this machine.`));
      else reject(err);
    });
    server.listen(port, host, resolve);
  });
}

/**
 * Connects to MongoDB and serves the explorer over HTTP: the UI at `/` and
 * its read-only API below `/api`. Resolves once the server accepts requests.
 */
export async function startExplorer(options: CliOptions): Promise<RunningExplorer> {
  let redactPaths: string[];
  try {
    redactPaths = normalizeRedactFields(options.redactFields);
  } catch (err) {
    throw new UsageError(err instanceof Error ? err.message : String(err));
  }
  const client = new MongoClient(options.uri, { appName: 'mongo-explorer', serverSelectionTimeoutMS: 8000 });

  try {
    try {
      await client.connect();
    } catch (err) {
      throw new StartError(`Could not connect to ${hostsInUri(options.uri)}: ${err instanceof Error ? err.message : String(err)}`);
    }
    const database = await chooseDatabase(client, options);
    const db = client.db(database);
    try {
      // The first real command is where wrong credentials and missing permissions show up.
      await db.command({ ping: 1 });
    } catch (err) {
      throw new StartError(`Could not use database "${database}": ${err instanceof Error ? err.message : String(err)}`);
    }

    const service = new ExplorerService(async () => ({ db: db as unknown as DbLike, bson: BSON }), {
      includeCollections: options.includeCollections,
      excludeCollections: options.excludeCollections,
      redactPaths,
      maxPageSize: DEFAULT_MAX_PAGE_SIZE,
      queryTimeoutMs: DEFAULT_QUERY_TIMEOUT_MS,
    });
    const handler = createExplorerHandler({
      service,
      assetsPath: distPath,
      queryTimeoutMs: DEFAULT_QUERY_TIMEOUT_MS,
      logError: (message, err) => console.error(message, err),
    });

    const localOnly = LOOPBACK_HOSTS.has(options.host);
    const server = createServer((req, res) => {
      // A page on another site can make a browser send requests to a local server under a
      // name of its own (DNS rebinding). Such requests never carry a local Host header.
      if (localOnly && !LOOPBACK_HOSTS.has(hostnameOf(req.headers.host))) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Mongo Explorer only answers requests addressed to this machine.');
        return;
      }
      handler(req, res);
    });
    await listen(server, options.port, options.host);

    const { port } = server.address() as AddressInfo;
    const shownHost = options.host === '0.0.0.0' || options.host === '::' ? 'localhost' : options.host;
    return {
      url: `http://${shownHost.includes(':') ? `[${shownHost}]` : shownHost}:${port}`,
      database,
      exposed: !localOnly,
      close: async () => {
        await new Promise<void>((resolve) => {
          server.close(() => resolve());
          server.closeAllConnections();
        });
        await client.close();
      },
    };
  } catch (err) {
    await client.close().catch(() => undefined);
    throw err;
  }
}
