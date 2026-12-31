// Sign-in against Netlify Identity through its plain HTTP interface.
// No external library, so the same file works on the site and in the extension.

import { load, save } from './storage.js';
import { API_BASE } from './config.js';

const IDENTITY = `${API_BASE}/.netlify/identity`;
const SCRIPTS = `${API_BASE}/.netlify/functions/scripts`;
let session = null;

export class ApiError extends Error {
  constructor(status, network = false) {
    super(network ? 'network' : `status ${status}`);
    this.status = status;
    this.network = network;
  }
}

async function request(url, options) {
  let res;
  try {
    res = await fetch(url, options);
  } catch {
    throw new ApiError(0, true);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status);
  return data;
}

const json = (body, token) => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  body: JSON.stringify(body),
});

// True when this address has the accounts service. Without it the app runs in local mode.
export async function available() {
  try {
    const res = await fetch(`${IDENTITY}/settings`);
    return res.ok && (res.headers.get('content-type') || '').includes('json');
  } catch {
    return false;
  }
}

async function establish(tokens) {
  const user = await request(`${IDENTITY}/user`, { headers: { Authorization: `Bearer ${tokens.access_token}` } });
  session = {
    access: tokens.access_token,
    refresh: tokens.refresh_token,
    expiresAt: Date.now() + (tokens.expires_in || 3600) * 1000,
    user: { id: user.id, email: user.email },
  };
  await save('session', session);
  return session.user;
}

const grant = (params) => request(`${IDENTITY}/token`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams(params),
});

export async function login(email, password) {
  return establish(await grant({ grant_type: 'password', username: email, password }));
}

// The saved session is trusted without a network call, so a phone with no
// reception can still open the scripts it already has.
export async function restore() {
  session = await load('session', null);
  return session ? session.user : null;
}

export async function getToken() {
  if (!session) throw new ApiError(401);
  if (Date.now() < session.expiresAt - 60_000) return session.access;
  const tokens = await grant({ grant_type: 'refresh_token', refresh_token: session.refresh });
  session.access = tokens.access_token;
  session.refresh = tokens.refresh_token || session.refresh;
  session.expiresAt = Date.now() + (tokens.expires_in || 3600) * 1000;
  await save('session', session);
  return session.access;
}

export async function logout() {
  const token = session && session.access;
  session = null;
  await save('session', null);
  if (token) fetch(`${IDENTITY}/logout`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } }).catch(() => {});
}

export function recover(email) {
  return request(`${IDENTITY}/recover`, json({ email }));
}

// kind: 'invite' (first password, from the invitation mail) or 'recovery' (forgotten password).
export async function setPassword(kind, token, password) {
  if (kind === 'invite') {
    return establish(await request(`${IDENTITY}/verify`, json({ type: 'signup', token, password })));
  }
  const tokens = await request(`${IDENTITY}/verify`, json({ type: 'recovery', token }));
  await request(`${IDENTITY}/user`, { ...json({ password }, tokens.access_token), method: 'PUT' });
  return establish(tokens);
}

// Calls the scripts service as the signed-in user.
export async function api(method, body) {
  let token;
  try {
    token = await getToken();
  } catch (e) {
    throw e.network ? e : new ApiError(401);
  }
  return request(SCRIPTS, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });
}
