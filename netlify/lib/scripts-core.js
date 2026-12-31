// Script storage rules, independent of Netlify so the same code runs in tests.
// The caller supplies the user id (taken from the verified login token, never
// from the request) and a store with list(prefix), get(key), set(key, value).
// Every key is built here as `${userId}/${scriptId}`, so one user's requests
// can never address another user's scripts.

export const LIMITS = { text: 200_000, title: 200, scripts: 500, batch: 50 };
const USER_ID = /^[A-Za-z0-9-]{8,64}$/;
const SCRIPT_ID = /^[a-z0-9][a-z0-9-]{7,39}$/;

const reply = (status, body) => ({ status, body });
const sameContent = (a, b) => a.title === b.title && a.text === b.text && !!a.deleted === !!b.deleted;

function clean(item) {
  if (!item || typeof item !== 'object') return null;
  const { id, title = '', text = '', deleted = false, baseUpdatedAt = 0 } = item;
  if (typeof id !== 'string' || !SCRIPT_ID.test(id)) return null;
  if (typeof title !== 'string' || title.length > LIMITS.title) return null;
  if (typeof text !== 'string' || text.length > LIMITS.text) return null;
  if (typeof baseUpdatedAt !== 'number') return null;
  return { id, title, text: deleted ? '' : text, deleted: !!deleted, baseUpdatedAt };
}

export async function handle({ userId, method, body, store, now = Date.now(), newId }) {
  if (typeof userId !== 'string' || !USER_ID.test(userId)) return reply(401, { error: 'unauthorized' });
  const prefix = `${userId}/`;

  if (method === 'GET') {
    const keys = await store.list(prefix);
    const scripts = (await Promise.all(keys.map((k) => store.get(k)))).filter(Boolean);
    return reply(200, { now, scripts });
  }

  if (method === 'PUT') {
    const items = body && Array.isArray(body.scripts) ? body.scripts.map(clean) : null;
    if (!items || !items.length || items.length > LIMITS.batch || items.includes(null)) {
      return reply(400, { error: 'invalid' });
    }
    const existing = new Set(await store.list(prefix));
    const saved = [];
    for (const item of items) {
      const key = prefix + item.id;
      const current = existing.has(key) ? await store.get(key) : null;
      const incoming = { id: item.id, title: item.title, text: item.text, deleted: item.deleted, updatedAt: now };
      if (!current && existing.size >= LIMITS.scripts) return reply(413, { error: 'too_many', scripts: saved });

      // Another device of the same user saved a newer version than the one this
      // device started from: keep the server version and store this one as a copy.
      if (current && current.updatedAt > item.baseUpdatedAt && !sameContent(current, incoming)) {
        if (!incoming.deleted) {
          const copy = { ...incoming, id: newId(), conflictOf: item.id };
          await store.set(prefix + copy.id, copy);
          existing.add(prefix + copy.id);
          saved.push(copy);
        }
        saved.push(current);
      } else {
        await store.set(key, incoming);
        existing.add(key);
        saved.push(incoming);
      }
    }
    return reply(200, { now, scripts: saved });
  }

  return reply(405, { error: 'method' });
}
