import { parseArgs } from 'node:util';

export const DEFAULT_PORT = 8017;
export const DEFAULT_HOST = '127.0.0.1';

export interface CliOptions {
  /** The MongoDB connection string. */
  uri: string;
  /** The database to browse; taken from the connection string when omitted. */
  database?: string;
  host: string;
  /** 0 lets the operating system pick a free port. */
  port: number;
  redactFields: string[];
  includeCollections: string[];
  excludeCollections: string[];
}

export type Command = { kind: 'run'; options: CliOptions } | { kind: 'help' } | { kind: 'version' };

/** A mistake in how the command was called, reported without a stack trace. */
export class UsageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UsageError';
  }
}

export const USAGE = `Browse a MongoDB database in the browser, read-only.

Usage
  mongo-explorer <connection-string> [options]

  The connection string may also come from the MONGODB_URI environment variable.

Options
  -d, --database <name>   Database to browse (default: the one in the connection string)
  -p, --port <number>     Port to serve on (default: ${DEFAULT_PORT})
  -H, --host <address>    Address to listen on (default: ${DEFAULT_HOST}, this machine only)
      --redact <fields>   Field paths whose values are never shown, comma-separated
      --exclude <names>   Collections to hide, comma-separated
      --include <names>   Show only these collections, comma-separated
  -h, --help              Show this help
  -v, --version           Show the version

Examples
  mongo-explorer mongodb://localhost:27017/shop
  mongo-explorer "mongodb+srv://user:secret@cluster.example.net" --database shop --port 9000
  mongo-explorer mongodb://localhost/shop --redact passwordHash,profile.ssn --exclude sessions
`;

/** `--redact a,b --redact c` and `--redact a,b,c` both mean three fields. */
const list = (values: string[] | undefined): string[] =>
  (values ?? [])
    .flatMap((value) => value.split(','))
    .map((value) => value.trim())
    .filter(Boolean);

function parsePort(text: string | undefined): number {
  if (text === undefined) return DEFAULT_PORT;
  const port = Number(text);
  if (!/^\d+$/.test(text) || port > 65535) throw new UsageError(`--port must be a number from 0 to 65535, not "${text}".`);
  return port;
}

export function parseCommand(argv: string[], env: Record<string, string | undefined> = process.env): Command {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        database: { type: 'string', short: 'd' },
        port: { type: 'string', short: 'p' },
        host: { type: 'string', short: 'H' },
        redact: { type: 'string', multiple: true },
        exclude: { type: 'string', multiple: true },
        include: { type: 'string', multiple: true },
        help: { type: 'boolean', short: 'h' },
        version: { type: 'boolean', short: 'v' },
      },
    });
  } catch (err) {
    throw new UsageError(err instanceof Error ? err.message : String(err));
  }
  const { values, positionals } = parsed;

  if (values.help) return { kind: 'help' };
  if (values.version) return { kind: 'version' };

  if (positionals.length > 1) {
    throw new UsageError('Expected one connection string. If it contains "&" or "?", put it in quotes.');
  }
  const uri = positionals[0] ?? env.MONGODB_URI;
  if (!uri) {
    throw new UsageError('A MongoDB connection string is required, as an argument or in MONGODB_URI.');
  }
  if (!/^mongodb(\+srv)?:\/\//.test(uri)) {
    throw new UsageError('The connection string has to start with mongodb:// or mongodb+srv://.');
  }

  return {
    kind: 'run',
    options: {
      uri,
      database: values.database?.trim() || undefined,
      host: values.host?.trim() || DEFAULT_HOST,
      port: parsePort(values.port),
      redactFields: list(values.redact),
      includeCollections: list(values.include),
      excludeCollections: list(values.exclude),
    },
  };
}
