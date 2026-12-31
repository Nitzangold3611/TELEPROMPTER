// Netlify wrapper around the storage rules in ../lib/scripts-core.js.
// Netlify verifies the Identity token in the Authorization header and puts the
// user in context.clientContext.user; a request without a valid token has none.

import { randomUUID } from 'node:crypto';
import { connectLambda, getStore } from '@netlify/blobs';
import { handle } from '../lib/scripts-core.js';

export const handler = async (event, context) => {
  const user = context.clientContext && context.clientContext.user;
  connectLambda(event);
  const blobs = getStore({ name: 'scripts', consistency: 'strong' });
  const store = {
    list: async (prefix) => (await blobs.list({ prefix })).blobs.map((b) => b.key),
    get: (key) => blobs.get(key, { type: 'json' }),
    set: (key, value) => blobs.setJSON(key, value),
  };

  let body = null;
  try {
    body = event.body ? JSON.parse(event.body) : null;
  } catch {
    return { statusCode: 400, body: JSON.stringify({ error: 'invalid' }) };
  }

  const result = await handle({
    userId: user && user.sub,
    method: event.httpMethod,
    body,
    store,
    newId: randomUUID,
  });
  return {
    statusCode: result.status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    body: JSON.stringify(result.body),
  };
};
