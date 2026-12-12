import { describe, expect, it } from 'vitest';
import { DEFAULT_HOST, DEFAULT_PORT, parseCommand, UsageError } from '../src/args.js';

const run = (argv: string[], env: Record<string, string | undefined> = {}) => {
  const command = parseCommand(argv, env);
  if (command.kind !== 'run') throw new Error(`expected a run command, got ${command.kind}`);
  return command.options;
};

describe('parseCommand', () => {
  it('needs nothing but a connection string', () => {
    expect(run(['mongodb://localhost:27017/shop'])).toEqual({
      uri: 'mongodb://localhost:27017/shop',
      database: undefined,
      host: DEFAULT_HOST,
      port: DEFAULT_PORT,
      redactFields: [],
      includeCollections: [],
      excludeCollections: [],
    });
  });

  it('reads the options in their long and short forms', () => {
    expect(
      run([
        'mongodb+srv://user:secret@cluster.example.net',
        '-d',
        'shop',
        '-p',
        '9000',
        '--host',
        '0.0.0.0',
        '--redact',
        'passwordHash, profile.ssn',
        '--redact',
        'tokens.value',
        '--exclude',
        'sessions,tmp',
        '--include',
        'users',
      ]),
    ).toMatchObject({
      database: 'shop',
      port: 9000,
      host: '0.0.0.0',
      redactFields: ['passwordHash', 'profile.ssn', 'tokens.value'],
      excludeCollections: ['sessions', 'tmp'],
      includeCollections: ['users'],
    });
    expect(run(['mongodb://localhost/shop', '--port=0']).port).toBe(0);
  });

  it('falls back to MONGODB_URI', () => {
    expect(run([], { MONGODB_URI: 'mongodb://db.internal/shop' }).uri).toBe('mongodb://db.internal/shop');
    expect(run(['mongodb://localhost/a'], { MONGODB_URI: 'mongodb://db.internal/b' }).uri).toBe('mongodb://localhost/a');
  });

  it('answers --help and --version without a connection string', () => {
    expect(parseCommand(['--help'], {})).toEqual({ kind: 'help' });
    expect(parseCommand(['-h', 'mongodb://localhost/shop'], {})).toEqual({ kind: 'help' });
    expect(parseCommand(['--version'], {})).toEqual({ kind: 'version' });
  });

  it.each([
    [[], /connection string is required/],
    [['localhost:27017/shop'], /has to start with mongodb:\/\//],
    [['postgres://localhost/shop'], /has to start with mongodb:\/\//],
    [['mongodb://localhost/shop', 'extra'], /one connection string/],
    [['mongodb://localhost/shop', '--port', 'abc'], /--port/],
    [['mongodb://localhost/shop', '--port', '70000'], /--port/],
    [['mongodb://localhost/shop', '--port', '-1'], /./],
    [['mongodb://localhost/shop', '--nope'], /nope/],
  ] as Array<[string[], RegExp]>)('rejects %j', (argv, message) => {
    expect(() => parseCommand(argv, {})).toThrow(UsageError);
    expect(() => parseCommand(argv, {})).toThrow(message);
  });
});
