// Local stand-in for Netlify, for tests only: serves site/, imitates the sign-in
// service with two fixed users, and runs the real storage rules from
// netlify/lib/scripts-core.js against an in-memory store. Nothing here is deployed.

import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handle } from '../netlify/lib/scripts-core.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'site');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const USERS = {
  'a@test.local': { id: 'aaaaaaaa-0000-4000-8000-000000000001', password: 'password-a' },
  'b@test.local': { id: 'bbbbbbbb-0000-4000-8000-000000000002', password: 'password-b' },
};
const tokens = new Map(); // access token -> email
const data = new Map();
const store = {
  list: async (prefix) => [...data.keys()].filter((k) => k.startsWith(prefix)),
  get: async (key) => (data.has(key) ? structuredClone(data.get(key)) : null),
  set: async (key, value) => void data.set(key, structuredClone(value)),
};

const send = (res, status, body, type = 'application/json') => {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
};
const read = (req) => new Promise((ok) => {
  let raw = '';
  req.on('data', (c) => { raw += c; });
  req.on('end', () => ok(raw));
});
const bearer = (req) => tokens.get((req.headers.authorization || '').replace('Bearer ', ''));

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  if (p === '/.netlify/identity/settings') return send(res, 200, { disable_signup: true });
  if (p === '/.netlify/identity/token') {
    const form = new URLSearchParams(await read(req));
    const email = form.get('username');
    const u = USERS[email];
    if (form.get('grant_type') !== 'password' || !u || u.password !== form.get('password')) {
      return send(res, 400, { error: 'invalid_grant' });
    }
    const token = randomUUID();
    tokens.set(token, email);
    return send(res, 200, { access_token: token, refresh_token: randomUUID(), expires_in: 3600 });
  }
  if (p === '/.netlify/identity/user') {
    const email = bearer(req);
    return email ? send(res, 200, { id: USERS[email].id, email }) : send(res, 401, {});
  }
  if (p === '/.netlify/identity/logout') {
    tokens.delete((req.headers.authorization || '').replace('Bearer ', ''));
    return send(res, 204, {});
  }
  if (p === '/.netlify/identity/recover') return send(res, 200, {});
  if (p === '/.netlify/functions/scripts') {
    const email = bearer(req);
    let body = null;
    try { body = JSON.parse((await read(req)) || 'null'); } catch { return send(res, 400, { error: 'invalid' }); }
    const out = await handle({ userId: email && USERS[email].id, method: req.method, body, store, newId: randomUUID });
    return send(res, out.status, out.body);
  }
  try {
    const file = path.join(ROOT, path.normalize(p === '/' ? '/index.html' : p));
    if (!file.startsWith(ROOT)) return send(res, 403, 'no', 'text/plain');
    send(res, 200, await readFile(file), TYPES[path.extname(file)] || 'application/octet-stream');
  } catch {
    send(res, 404, 'not found', 'text/plain');
  }
}).listen(8124);
