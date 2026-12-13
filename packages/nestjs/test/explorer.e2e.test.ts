import 'reflect-metadata';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  type CanActivate,
  type ExecutionContext,
  type INestApplication,
  Injectable,
  Module,
  type Provider,
  UnauthorizedException,
} from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { MongooseModule } from '@nestjs/mongoose';
import { Decimal128, Double, Int32, Long, MongoClient, ObjectId } from 'mongodb';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';
import { MongoExplorerModule, type MongoExplorerOptions } from '../src/index.js';

const DB_NAME = 'explorer_test';
const USER_COUNT = 30;
const firstUserId = new ObjectId('65a1b2c3d4e5f60718293a00');

let mongod: MongoMemoryServer;
let client: MongoClient;
let assetsPath: string;
const apps: INestApplication[] = [];

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  client = await MongoClient.connect(mongod.getUri());
  const db = client.db(DB_NAME);

  await db.collection('users').insertMany(
    Array.from({ length: USER_COUNT }, (_, i) => ({
      _id: new ObjectId(firstUserId.toHexString().slice(0, -2) + i.toString(16).padStart(2, '0')),
      name: `User ${String(i).padStart(2, '0')}`,
      email: `user${i}@example.com`,
      age: new Int32(20 + i),
      passwordHash: `hash-${i}`,
      profile: { ssn: `ssn-${i}`, city: i % 2 ? 'Oslo' : 'Lima' },
      tokens: [{ value: `token-${i}`, label: 'cli' }],
      createdAt: new Date(Date.UTC(2024, 0, 1 + i)),
    })),
  );
  await db.collection('users').createIndex({ email: 1 }, { unique: true });
  await db.collection<{ _id: string }>('types').insertOne({
    _id: 'types-1',
    long: Long.fromString('9007199254740993'),
    decimal: Decimal128.fromString('19.99'),
    double: new Double(1),
    int: new Int32(7),
    nothing: null,
  } as { _id: string });
  await db.collection('sessions').insertOne({ token: 'secret' });
  await db.createCollection('adults', { viewOn: 'users', pipeline: [{ $match: { age: { $gte: 40 } } }] });

  // A stand-in for the built UI.
  assetsPath = mkdtempSync(join(tmpdir(), 'mongo-explorer-ui-'));
  mkdirSync(join(assetsPath, 'assets'));
  writeFileSync(join(assetsPath, 'index.html'), '<!doctype html><title>Mongo Explorer</title>');
  writeFileSync(join(assetsPath, 'assets', 'app.js'), 'console.log("ui")');
});

// NestFactory ends the process when a method of the application throws. Nothing the
// explorer does may get that far, least of all a lookup it means to recover from.
let exit: MockInstance<typeof process.exit>;
beforeEach(() => {
  exit = vi.spyOn(process, 'exit').mockImplementation((code) => {
    throw new Error(`process.exit(${code}) was called`);
  });
});

afterEach(async () => {
  delete process.env.NODE_ENV;
  await Promise.all(apps.splice(0).map((app) => app.close()));
  expect(exit).not.toHaveBeenCalled();
  exit.mockRestore();
});

afterAll(async () => {
  await client?.close();
  await mongod?.stop();
  if (assetsPath) rmSync(assetsPath, { recursive: true, force: true });
});

/** Starts a Nest application with the explorer mounted and returns the explorer's base URL. */
async function start(
  options: MongoExplorerOptions = {},
  { mongoose = true, mountPath = 'mongo-explorer', providers = [] as Provider[] } = {},
) {
  class AppModule {}
  Module({
    imports: mongoose ? [MongooseModule.forRoot(mongod.getUri(), { dbName: DB_NAME })] : [],
    providers,
  })(AppModule);

  const app = await NestFactory.create(AppModule, { logger: false });
  apps.push(app);
  MongoExplorerModule.setup(mountPath, app, { assetsPath, ...options });
  await app.listen(0, '127.0.0.1');
  return `${await app.getUrl()}/mongo-explorer`;
}

const query = (params: Record<string, unknown>) =>
  new URLSearchParams(
    Object.entries(params).map(([key, value]) => [key, typeof value === 'string' ? value : JSON.stringify(value)]),
  ).toString();

async function getJson(url: string, init?: RequestInit) {
  const response = await fetch(url, init);
  return { status: response.status, body: (await response.json()) as any, headers: response.headers };
}

describe('connection', () => {
  it('finds the @nestjs/mongoose connection by itself', async () => {
    const base = await start();
    const { status, body } = await getJson(`${base}/api/meta`);
    expect(status).toBe(200);
    expect(body).toEqual({ database: DB_NAME, readOnly: true, limits: { maxPageSize: 100, defaultPageSize: 25 } });
  });

  it.each([
    ['a Db', () => client.db(DB_NAME)],
    ['a factory returning a Db', () => async () => client.db(DB_NAME)],
    ['a MongoClient', () => client],
  ])('accepts %s', async (label, connection) => {
    const base = await start({ connection: connection() }, { mongoose: false });
    const { body } = await getJson(`${base}/api/meta`);
    // A bare client browses its default database.
    expect(body.database).toBe(label === 'a MongoClient' ? 'test' : DB_NAME);
  });

  it('explains a Db that comes from another copy of the driver', async () => {
    // Looks like a Db, but was not made by the `mongodb` module the explorer loads.
    const foreignDb = { databaseName: DB_NAME, collection: () => ({}), listCollections: () => ({}) };
    const base = await start({ connection: foreignDb }, { mongoose: false });
    const { status, body } = await getJson(`${base}/api/meta`);
    expect(status).toBe(500);
    expect(body.error).toEqual({ code: 'misconfigured', message: expect.stringContaining('different copy of the "mongodb" package') });
  });

  it('fails at setup when there is no connection to use', async () => {
    await expect(start({}, { mongoose: false })).rejects.toThrow(/no MongoDB connection found/);
    await expect(start({ connection: { not: 'a connection' } }, { mongoose: false })).rejects.toThrow(
      /must be a Mongoose Connection/,
    );
  });
});

describe('collections', () => {
  it('lists visible collections with their counts', async () => {
    const base = await start({ excludeCollections: ['sessions'] });
    const { body } = await getJson(`${base}/api/collections`);
    expect(body.collections).toEqual([
      { name: 'adults', type: 'view', count: null },
      { name: 'types', type: 'collection', count: 1 },
      { name: 'users', type: 'collection', count: USER_COUNT },
    ]);
  });

  it('measures visible storage without counting views or excluded collections', async () => {
    const base = await start({ excludeCollections: ['sessions'] });
    const { body } = await getJson(`${base}/api/storage`);
    expect(body.collections.map((entry: any) => entry.name)).toEqual(['types', 'users']);
    for (const { size } of body.collections) {
      expect(size.data).toBeGreaterThan(0);
      expect(size.allocated).toBeGreaterThanOrEqual(0);
      expect(size.indexes).toBeGreaterThanOrEqual(0);
      expect(size.total).toBe(size.allocated + size.indexes);
    }
  });

  it('treats hidden collections as missing everywhere', async () => {
    const base = await start({ includeCollections: [/^u/g], excludeCollections: [] });
    const { body } = await getJson(`${base}/api/collections`);
    expect(body.collections.map((c: any) => c.name)).toEqual(['users']);

    for (const path of ['documents', 'info', `document?${query({ id: 'x' })}`]) {
      expect((await getJson(`${base}/api/collections/sessions/${path}`)).status).toBe(404);
    }
    // The stateful /g flag must not make every other check fail.
    expect((await getJson(`${base}/api/collections/users/documents`)).status).toBe(200);
    expect((await getJson(`${base}/api/collections/users/documents`)).status).toBe(200);
  });

  it('describes indexes and storage', async () => {
    const base = await start();
    const users = (await getJson(`${base}/api/collections/users/info`)).body;
    expect(users).toMatchObject({ name: 'users', type: 'collection', stats: { count: USER_COUNT } });
    expect(users.stats.size).toBeGreaterThan(0);
    expect(users.indexes).toEqual([
      expect.objectContaining({ name: '_id_', key: { _id: 1 } }),
      expect.objectContaining({ name: 'email_1', key: { email: 1 }, unique: true }),
    ]);

    const view = (await getJson(`${base}/api/collections/adults/info`)).body;
    expect(view).toEqual({ name: 'adults', type: 'view', stats: null, indexes: [] });

    expect((await getJson(`${base}/api/collections/nope/info`)).status).toBe(404);
  });
});

describe('documents', () => {
  it('pages through a collection', async () => {
    const base = await start();
    const first = (await getJson(`${base}/api/collections/users/documents`)).body;
    expect(first).toMatchObject({ total: USER_COUNT, skip: 0, limit: 25 });
    expect(first.documents).toHaveLength(25);

    const last = (await getJson(`${base}/api/collections/users/documents?${query({ skip: 25, limit: 25 })}`)).body;
    expect(last.documents).toHaveLength(5);
  });

  it('caps the page size', async () => {
    const base = await start({ maxPageSize: 10 });
    const { body } = await getJson(`${base}/api/collections/users/documents?${query({ limit: 1000 })}`);
    expect(body.limit).toBe(10);
    expect(body.documents).toHaveLength(10);
  });

  it('filters and sorts', async () => {
    const base = await start();
    const url = `${base}/api/collections/users/documents?${query({
      filter: { 'profile.city': 'Oslo', createdAt: { $gte: { $date: '2024-01-21T00:00:00Z' } } },
      sort: { age: -1 },
    })}`;
    const { body } = await getJson(url);
    expect(body.total).toBe(5);
    expect(body.documents.map((d: any) => d.name)).toEqual(['User 29', 'User 27', 'User 25', 'User 23', 'User 21']);

    const byId = await getJson(
      `${base}/api/collections/users/documents?${query({ filter: { _id: { $oid: firstUserId.toHexString() } } })}`,
    );
    expect(byId.body.documents.map((d: any) => d.name)).toEqual(['User 00']);
  });

  it('counts the documents of a view', async () => {
    const base = await start();
    const { body } = await getJson(`${base}/api/collections/adults/documents`);
    expect(body.total).toBe(10);
  });

  it('keeps BSON types exact', async () => {
    const base = await start();
    const { body } = await getJson(`${base}/api/collections/types/documents`);
    expect(body.documents).toEqual([
      {
        _id: 'types-1',
        long: { $numberLong: '9007199254740993' },
        decimal: { $numberDecimal: '19.99' },
        double: { $numberDouble: '1.0' },
        int: { $numberInt: '7' },
        nothing: null,
      },
    ]);

    const user = (await getJson(`${base}/api/collections/users/documents?${query({ limit: 1 })}`)).body.documents[0];
    expect(user._id).toEqual({ $oid: firstUserId.toHexString() });
    expect(user.age).toEqual({ $numberInt: '20' });
    expect(user.createdAt).toEqual({ $date: { $numberLong: String(Date.UTC(2024, 0, 1)) } });
  });

  it('fetches one document by its _id, whatever its type', async () => {
    const base = await start();
    const byObjectId = await getJson(
      `${base}/api/collections/users/document?${query({ id: { $oid: firstUserId.toHexString() } })}`,
    );
    expect(byObjectId.body.document.name).toBe('User 00');

    const byString = await getJson(`${base}/api/collections/types/document?${query({ id: '"types-1"' })}`);
    expect(byString.body.document._id).toBe('types-1');

    expect((await getJson(`${base}/api/collections/types/document?${query({ id: '"nope"' })}`)).status).toBe(404);
    // An object-valued id is compared literally, never run as operators.
    expect((await getJson(`${base}/api/collections/types/document?${query({ id: { $ne: null } })}`)).status).toBe(404);
    expect((await getJson(`${base}/api/collections/types/document`)).status).toBe(400);
  });

  it('explains rejected queries', async () => {
    const base = await start();
    const documents = `${base}/api/collections/users/documents`;

    const javascript = await getJson(`${documents}?${query({ filter: { $where: 'true' } })}`);
    expect(javascript.status).toBe(400);
    expect(javascript.body.error).toEqual({ code: 'bad_request', message: expect.stringContaining('$where') });

    const malformed = await getJson(`${documents}?${query({ filter: '{ nope' })}`);
    expect(malformed.status).toBe(400);

    const unknownOperator = await getJson(`${documents}?${query({ filter: { age: { $nope: 1 } } })}`);
    expect(unknownOperator.status).toBe(400);
    expect(unknownOperator.body.error.message).toContain('$nope');

    expect((await getJson(`${documents}?${query({ sort: { age: 'up' } })}`)).status).toBe(400);
    expect((await getJson(`${documents}?${query({ skip: -5 })}`)).status).toBe(400);
  });
});

describe('redaction', () => {
  const redactFields = ['passwordHash', 'profile.ssn', 'tokens.value'];

  it('never sends redacted values', async () => {
    const base = await start({ redactFields });
    const list = await fetch(`${base}/api/collections/users/documents`);
    const listText = await list.text();
    expect(listText).not.toMatch(/hash-\d|ssn-\d|token-\d/);
    expect(JSON.parse(listText).documents[0]).toMatchObject({
      name: 'User 00',
      passwordHash: { $redacted: true },
      profile: { ssn: { $redacted: true }, city: 'Lima' },
      tokens: [{ value: { $redacted: true }, label: 'cli' }],
    });

    const one = await fetch(
      `${base}/api/collections/users/document?${query({ id: { $oid: firstUserId.toHexString() } })}`,
    );
    expect(await one.text()).not.toMatch(/hash-\d|ssn-\d|token-\d/);
  });

  it('refuses queries that would probe redacted values', async () => {
    const base = await start({ redactFields });
    const documents = `${base}/api/collections/users/documents`;
    for (const params of [
      { filter: { passwordHash: { $gt: 'hash-1' } } },
      { filter: { 'tokens.value': 'token-3' } },
      { filter: { $expr: { $eq: ['$passwordHash', 'hash-1'] } } },
      { sort: { 'profile.ssn': 1 } },
    ]) {
      expect((await getJson(`${documents}?${query(params)}`)).status, JSON.stringify(params)).toBe(400);
    }
    expect((await getJson(`${documents}?${query({ filter: { 'profile.city': 'Oslo' } })}`)).body.total).toBe(15);
  });
});

describe('access', () => {
  it('is read-only', async () => {
    const base = await start();
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      const response = await fetch(`${base}/api/collections/users/documents`, { method });
      expect(response.status).toBe(405);
      expect(response.headers.get('allow')).toBe('GET, HEAD');
    }
  });

  it('applies a guard function to the API and the UI', async () => {
    const base = await start({ guard: (request) => request.headers['x-key'] === 'open' });
    expect((await getJson(`${base}/api/meta`)).status).toBe(403);
    expect((await fetch(`${base}/`)).status).toBe(403);
    expect((await fetch(`${base}/assets/app.js`)).status).toBe(403);
    expect((await getJson(`${base}/api/meta`, { headers: { 'x-key': 'open' } })).status).toBe(200);
  });

  it('lets a guard write its own response', async () => {
    const base = await start({
      guard: (_request, response) => {
        response.setHeader('WWW-Authenticate', 'Basic realm="Mongo Explorer"');
        response.status(401).end();
        return false;
      },
    });
    const response = await fetch(`${base}/api/meta`);
    expect(response.status).toBe(401);
    expect(response.headers.get('www-authenticate')).toContain('Basic');
  });

  it('runs NestJS guards with an HTTP execution context', async () => {
    class KeyGuard implements CanActivate {
      canActivate(context: ExecutionContext) {
        const key = context.switchToHttp().getRequest().headers['x-key'];
        if (key === 'throw') throw new UnauthorizedException('Sign in first');
        return key === 'open';
      }
    }
    for (const guard of [KeyGuard, new KeyGuard()]) {
      const base = await start({ guard });
      expect((await getJson(`${base}/api/meta`)).status).toBe(403);
      expect((await getJson(`${base}/api/meta`, { headers: { 'x-key': 'open' } })).status).toBe(200);
      const thrown = await getJson(`${base}/api/meta`, { headers: { 'x-key': 'throw' } });
      expect(thrown.status).toBe(401);
      expect(thrown.body.error.message).toBe('Sign in first');
    }
  });

  it('takes a guard class from the application when it is a provider', async () => {
    class Keys {
      readonly valid = 'from-di';
    }
    Injectable()(Keys);
    class ProvidedGuard implements CanActivate {
      constructor(private readonly keys: Keys) {}
      canActivate(context: ExecutionContext) {
        return context.switchToHttp().getRequest().headers['x-key'] === this.keys.valid;
      }
    }
    Injectable()(ProvidedGuard);
    // What `emitDecoratorMetadata` writes in a compiled application.
    Reflect.defineMetadata('design:paramtypes', [Keys], ProvidedGuard);

    const base = await start({ guard: ProvidedGuard }, { providers: [Keys, ProvidedGuard] });
    expect((await getJson(`${base}/api/meta`, { headers: { 'x-key': 'from-di' } })).status).toBe(200);
    expect((await getJson(`${base}/api/meta`, { headers: { 'x-key': 'open' } })).status).toBe(403);

    // The same class cannot be built without the application supplying its dependency.
    await expect(start({ guard: ProvidedGuard })).rejects.toThrow(/not a provider in the application/);
  });

  it('stays off in production unless allowed', async () => {
    process.env.NODE_ENV = 'production';
    const off = await start();
    expect((await fetch(`${off}/api/meta`)).status).toBe(404);

    const on = await start({ allowInProduction: true });
    expect((await fetch(`${on}/api/meta`)).status).toBe(200);
  });
});

describe('UI', () => {
  it('redirects to the slash-terminated address, relatively', async () => {
    const base = await start();
    const response = await fetch(`${base}?x=1`, { redirect: 'manual' });
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('./mongo-explorer/?x=1');
  });

  it('serves the page with a strict content security policy', async () => {
    const base = await start();
    const response = await fetch(`${base}/`);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/html');
    expect(response.headers.get('content-security-policy')).toContain("script-src 'self'");
    expect(await response.text()).toContain('<title>Mongo Explorer</title>');
  });

  it('serves assets and nothing outside the UI directory', async () => {
    const base = await start();
    const asset = await fetch(`${base}/assets/app.js`);
    expect(asset.status).toBe(200);
    expect(asset.headers.get('cache-control')).toContain('immutable');
    expect(await asset.text()).toContain('console.log');

    expect((await fetch(`${base}/assets/missing.js`)).status).toBe(404);
    for (const escape of ['..%2f..%2fpackage.json', '%2e%2e/%2e%2e/package.json', 'assets/..%2f..%2f..%2fpackage.json']) {
      expect((await fetch(`${base}/${escape}`)).status, escape).not.toBe(200);
    }
  });

  it('works below a nested mount path', async () => {
    const root = (await start({}, { mountPath: '/admin/mongo/' })).replace(/\/mongo-explorer$/, '');
    expect((await getJson(`${root}/admin/mongo/api/meta`)).status).toBe(200);
    const redirect = await fetch(`${root}/admin/mongo`, { redirect: 'manual' });
    expect(redirect.headers.get('location')).toBe('./mongo/');
  });
});
