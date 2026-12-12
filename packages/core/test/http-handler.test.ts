import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createExplorerHandler, ExplorerError, type ExplorerGuard, type ExplorerService } from '../src/index.js';

/** The handler only routes and serves; a stand-in service shows where a request ended up. */
const service = {
  meta: async () => ({ database: 'shop' }),
  listCollections: async () => ({ collections: [] }),
  findDocuments: async (name: string, query: object) => ({ name, query }),
  getDocument: async (name: string, id: string | null) => {
    if (id === 'missing') throw new ExplorerError(404, 'not_found', 'No document with this _id.');
    if (id === 'boom') throw new Error('driver exploded');
    return { name, id };
  },
  collectionInfo: async (name: string) => ({ name }),
} as unknown as ExplorerService;

let root: string;
let assetsPath: string;
const servers: Server[] = [];
const logError = vi.fn();

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'mongo-explorer-core-'));
  assetsPath = join(root, 'ui');
  mkdirSync(join(assetsPath, 'assets'), { recursive: true });
  writeFileSync(join(assetsPath, 'index.html'), '<!doctype html><title>Mongo Explorer</title>');
  writeFileSync(join(assetsPath, 'assets', 'app.js'), 'console.log("ui")');
  writeFileSync(join(assetsPath, 'assets', 'mark.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
  writeFileSync(join(assetsPath, '.env'), 'SECRET=1');
  // A file next to the UI directory, which no request may reach.
  writeFileSync(join(root, 'outside.txt'), 'outside');
});

afterEach(async () => {
  logError.mockClear();
  await Promise.all(servers.splice(0).map((server) => new Promise((resolve) => server.close(resolve))));
});

afterAll(() => rmSync(root, { recursive: true, force: true }));

/** Serves the handler from a plain Node server, optionally the way Express would below a mount path. */
async function start({ guard, mountPath }: { guard?: ExplorerGuard; mountPath?: string } = {}) {
  const handler = createExplorerHandler({ service, guard, assetsPath, queryTimeoutMs: 5000, logError });
  const server = createServer((req, res) => {
    if (mountPath && req.url?.startsWith(mountPath)) {
      Object.assign(req, { originalUrl: req.url });
      req.url = req.url.slice(mountPath.length) || '/';
    }
    handler(req, res);
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return (server.address() as AddressInfo).port;
}

/** Sends the path exactly as written, which `fetch` would normalize first. */
function send(port: number, path: string, method = 'GET') {
  return new Promise<{ status: number; headers: Record<string, string | string[] | undefined>; body: string }>(
    (resolve, reject) => {
      const req = request({ host: '127.0.0.1', port, path, method }, (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => (body += chunk));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body }));
      });
      req.on('error', reject);
      req.end();
    },
  );
}

describe('API routes', () => {
  it('passes requests on to the service', async () => {
    const port = await start();
    expect(JSON.parse((await send(port, '/api/meta')).body)).toEqual({ database: 'shop' });
    expect(JSON.parse((await send(port, '/api/collections/order%20items/documents?filter=%7B%7D&limit=5')).body)).toEqual({
      name: 'order items',
      query: { filter: '{}', sort: null, skip: null, limit: '5' },
    });
    expect(JSON.parse((await send(port, '/api/collections/users/info')).body)).toEqual({ name: 'users' });
  });

  it('never caches answers and reports errors as JSON', async () => {
    const port = await start();
    const ok = await send(port, '/api/meta');
    expect(ok.headers['cache-control']).toBe('no-store');
    expect(ok.headers['x-content-type-options']).toBe('nosniff');

    const missing = await send(port, '/api/collections/users/document?id=missing');
    expect(missing.status).toBe(404);
    expect(JSON.parse(missing.body)).toEqual({ error: { code: 'not_found', message: 'No document with this _id.' } });

    expect((await send(port, '/api/nowhere')).status).toBe(404);
    expect((await send(port, '/api/collections/%E0%A4%A/documents')).status).toBe(400);
  });

  it('logs unexpected failures and keeps their details to itself', async () => {
    const port = await start();
    const failed = await send(port, '/api/collections/users/document?id=boom');
    expect(failed.status).toBe(500);
    expect(failed.body).not.toContain('driver exploded');
    expect(logError).toHaveBeenCalledOnce();
  });

  it('refuses anything that is not a read', async () => {
    const port = await start();
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      const response = await send(port, '/api/meta', method);
      expect(response.status).toBe(405);
      expect(response.headers.allow).toBe('GET, HEAD');
    }
  });
});

describe('UI', () => {
  it('serves the page at the root of a plain server', async () => {
    const port = await start();
    const page = await send(port, '/');
    expect(page.status).toBe(200);
    expect(page.headers['content-type']).toBe('text/html; charset=utf-8');
    expect(page.headers['content-security-policy']).toContain("script-src 'self'");
    expect(page.body).toContain('<title>Mongo Explorer</title>');
  });

  it('redirects to the slash-terminated address below a mount path', async () => {
    const port = await start({ mountPath: '/admin/explorer' });
    const redirect = await send(port, '/admin/explorer?x=1');
    expect(redirect.status).toBe(302);
    expect(redirect.headers.location).toBe('./explorer/?x=1');
    expect((await send(port, '/admin/explorer/')).status).toBe(200);
    expect((await send(port, '/admin/explorer/assets/app.js')).status).toBe(200);
  });

  it('serves assets with their type, their size and a long cache life', async () => {
    const port = await start();
    const script = await send(port, '/assets/app.js');
    expect(script.status).toBe(200);
    expect(script.headers['content-type']).toBe('text/javascript; charset=utf-8');
    expect(script.headers['content-length']).toBe('17');
    expect(script.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    expect(script.body).toBe('console.log("ui")');

    expect((await send(port, '/assets/mark.svg')).headers['content-type']).toBe('image/svg+xml');

    const head = await send(port, '/assets/app.js', 'HEAD');
    expect(head.status).toBe(200);
    expect(head.headers['content-length']).toBe('17');
    expect(head.body).toBe('');
  });

  it.each([
    '/assets/missing.js',
    '/assets',
    '/.env',
    '/../outside.txt',
    '/assets/../../outside.txt',
    '/..%2foutside.txt',
    '/%2e%2e/outside.txt',
    '/assets/..%5c..%5coutside.txt',
    '/assets/%2e%2e%2f%2e%2e%2foutside.txt',
    '/assets/app.js%00.txt',
  ])('answers 404 for %s', async (path) => {
    const port = await start();
    const response = await send(port, path);
    expect(response.status).toBe(404);
    expect(response.body).not.toContain('outside');
    expect(response.body).not.toContain('SECRET');
  });
});

describe('guard', () => {
  it('stands in front of the API and the UI alike', async () => {
    const port = await start({ guard: async (req) => req.url?.includes('key=open') ?? false });
    expect((await send(port, '/api/meta')).status).toBe(403);
    expect((await send(port, '/')).status).toBe(403);
    expect((await send(port, '/assets/app.js')).status).toBe(403);
    expect((await send(port, '/api/meta?key=open')).status).toBe(200);
  });

  it('may answer for itself, or throw an error that carries a status', async () => {
    const challenge = await start({
      guard: async (_req, res) => {
        res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="Mongo Explorer"' }).end();
        return false;
      },
    });
    const challenged = await send(challenge, '/api/meta');
    expect(challenged.status).toBe(401);
    expect(challenged.headers['www-authenticate']).toContain('Basic');

    const thrown = await start({
      guard: async () => {
        throw Object.assign(new Error('Sign in first'), { getStatus: () => 401 });
      },
    });
    const rejected = await send(thrown, '/api/meta');
    expect(rejected.status).toBe(401);
    expect(JSON.parse(rejected.body).error.message).toBe('Sign in first');
  });
});
