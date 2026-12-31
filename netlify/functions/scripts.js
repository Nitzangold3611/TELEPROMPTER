// Netlify wrapper around the storage rules in ../lib/scripts-core.js.
// Netlify verifies the Identity token in the Authorization header and puts the
// user in context.clientContext.user; a request without a valid token has none.

import { randomUUID } from 'node:crypto';
import { connectLambda, getStore } from '@netlify/blobs';
import { handle } from '../lib/scripts-core.js';

const json = (statusCode, body) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  body: JSON.stringify(body),
});

function makeStore(consistency) {
  const blobs = getStore({ name: 'scripts', consistency });
  return {
    list: async (prefix) => (await blobs.list({ prefix })).blobs.map((b) => b.key),
    get: (key) => blobs.get(key, { type: 'json' }),
    set: (key, value) => blobs.setJSON(key, value),
  };
}

export const handler = async (event, context) => {
  try {
    const user = context.clientContext && context.clientContext.user;
    connectLambda(event);

    let body = null;
    try {
      body = event.body ? JSON.parse(event.body) : null;
    } catch {
      return json(400, { error: 'invalid' });
    }

    const run = (consistency) => handle({
      userId: user && user.sub,
      method: event.httpMethod,
      body,
      store: makeStore(consistency),
      newId: randomUUID,
    });

    let result;
    try {
      result = await run('strong');
    } catch (e) {
      // Strong reads are not available in every function environment. The failure
      // happens on the first read, before anything is written, so a retry is safe.
      if (e.name !== 'BlobsConsistencyError') throw e;
      console.warn('scripts: strong consistency unavailable, using eventual');
      result = await run('eventual');
    }
    return json(result.status, result.body);
  } catch (e) {
    // Logged for diagnosis; the reply carries only the error type, never its content.
    console.error('scripts failed:', e && e.name, e && e.message);
    return json(500, { error: 'server', type: (e && e.name) || 'Error' });
  }
};
