import { test } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { once } from 'node:events';
import express from 'express';
import Redis from 'ioredis';
import { createRedisAccess } from '../utils/redis.js';
import { errorHandler } from '../middlewares/error.middleware.js';

test('serverless Redis survives disconnects/outages, isolates concurrent requests, closes sockets and never bypasses an outage', async () => {
  const url = new URL(process.env.TEST_REDIS_URL || 'redis://127.0.0.1:56379/15');
  assert.ok(['localhost', '127.0.0.1'].includes(url.hostname) && url.pathname === '/15', 'Disposable local Redis DB 15 only');
  const sockets = new Set(); let connections = 0;
  const proxy = net.createServer(socket => {
    connections++;
    const upstream = net.connect(Number(url.port), url.hostname);
    for (const stream of [socket, upstream]) { sockets.add(stream); stream.on('close', () => sockets.delete(stream)); stream.on('error', () => { socket.destroy(); upstream.destroy(); }); }
    socket.on('end', () => upstream.end()); upstream.on('end', () => socket.end());
    socket.pipe(upstream).pipe(socket);
  });
  proxy.listen(0, '127.0.0.1'); await once(proxy, 'listening');
  const port = proxy.address().port;
  const connection = `redis://127.0.0.1:${port}/15`;
  const old = new Redis(connection, { maxRetriesPerRequest: 2, connectTimeout: 300, commandTimeout: 1000, retryStrategy: n => n <= 3 ? 20 : null });
  old.on('error', () => {});
  const access = createRedisAccess(() => connection);
  const prior = process.env.VERCEL; process.env.VERCEL = '1';
  const app = express(); app.use(access.requestConnection);
  app.get('/static', (_req, res) => res.json({ ok: true }));
  app.get('/probe', async (_req, res) => {
    const ids = await Promise.all([access.redis.call('CLIENT', 'ID'), access.redis.call('CLIENT', 'ID')]);
    res.json({ ids });
  });
  app.use(errorHandler);
  const server = app.listen(0); await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  async function stopProxy() { for (const socket of sockets) socket.destroy(); await new Promise(resolve => proxy.close(resolve)); }
  try {
    assert.equal(await old.ping(), 'PONG');
    const ended = new Promise(resolve => old.once('end', resolve)); await stopProxy(); await ended;
    await assert.rejects(old.ping(), /closed/i, 'Reproduces the previous permanently-ended client');
    const unavailable = await fetch(origin + '/probe');
    assert.equal(unavailable.status, 503);
    assert.equal(unavailable.headers.get('retry-after'), '5');
    assert.match((await unavailable.json()).message, /temporarily unavailable/);
    proxy.listen(port, '127.0.0.1'); await once(proxy, 'listening');
    await assert.rejects(old.ping(), /closed/i, 'Server recovery alone cannot fix the old client');
    const before = connections;
    assert.equal((await fetch(origin + '/static')).status, 200);
    assert.equal(connections, before, 'Static routes must not open Redis sockets');
    const results = await Promise.all(Array.from({ length: 3 }, async () => {
      const response = await fetch(origin + '/probe'); assert.equal(response.status, 200); return (await response.json()).ids;
    }));
    assert.ok(results.every(ids => ids[0] === ids[1]), 'Concurrent commands within a request share one connection');
    assert.equal(new Set(results.map(ids => ids[0])).size, 3, 'Requests do not share frozen sockets');
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.equal(sockets.size, 0, 'Completed requests release both proxy socket ends');
    const later = await (await fetch(origin + '/probe')).json();
    assert.ok(results.every(ids => ids[0] !== later.ids[0]), 'Later requests use a new healthy connection');
  } finally {
    old.disconnect(); access.redis.disconnect();
    await new Promise(resolve => server.close(resolve));
    if (proxy.listening) await stopProxy();
    if (prior === undefined) delete process.env.VERCEL; else process.env.VERCEL = prior;
  }
});
