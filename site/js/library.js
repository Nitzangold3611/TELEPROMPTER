// A user's scripts on this device, kept under that user's own storage key.
// Local first: every change is saved here immediately and marked "dirty";
// sync() sends dirty scripts and pulls whatever changed elsewhere.

import { load, save } from './storage.js';

const BATCH = 50;

export const newId = () =>
  (crypto.randomUUID ? crypto.randomUUID() : `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`);

export class Library {
  constructor(userKey) {
    this.key = `lib:${userKey}`;
    this.scripts = {};
    this.currentId = null;
  }

  async load() {
    const data = await load(this.key, null);
    if (data) {
      this.scripts = data.scripts || {};
      this.currentId = data.currentId || null;
    }
  }

  persist() {
    return save(this.key, { scripts: this.scripts, currentId: this.currentId });
  }

  list() {
    return Object.values(this.scripts).filter((s) => !s.deleted).sort((a, b) => b.editedAt - a.editedAt);
  }

  get current() {
    const s = this.scripts[this.currentId];
    return s && !s.deleted ? s : null;
  }

  create(title = '', text = '') {
    const id = newId();
    this.scripts[id] = { id, title, text, updatedAt: 0, editedAt: Date.now(), dirty: true };
    this.currentId = id;
    return this.scripts[id];
  }

  update(id, patch) {
    Object.assign(this.scripts[id], patch, { dirty: true, editedAt: Date.now() });
  }

  remove(id) {
    const s = this.scripts[id];
    if (!s) return;
    if (!s.updatedAt) delete this.scripts[id]; // never reached the server
    else Object.assign(s, { deleted: true, text: '', dirty: true, editedAt: Date.now() });
    if (this.currentId === id) this.currentId = null;
  }

  // Takes a script as the server holds it. sentAt is the local edit time when it was
  // sent; if the user kept typing meanwhile, their newer text stays and remains dirty.
  apply(remote, sentAt) {
    const local = this.scripts[remote.id];
    if (local && local.dirty && local.editedAt !== sentAt) {
      if (sentAt !== undefined) local.updatedAt = remote.updatedAt;
      return;
    }
    // A read that lags behind our own last save must not bring an older version back.
    if (local && sentAt === undefined && remote.updatedAt < local.updatedAt) return;
    if (remote.deleted) {
      delete this.scripts[remote.id];
      return;
    }
    this.scripts[remote.id] = { ...remote, editedAt: local ? local.editedAt : remote.updatedAt, dirty: false };
  }

  async sync(api) {
    const dirty = Object.values(this.scripts).filter((s) => s.dirty);
    for (let i = 0; i < dirty.length; i += BATCH) {
      const chunk = dirty.slice(i, i + BATCH);
      const sentAt = Object.fromEntries(chunk.map((s) => [s.id, s.editedAt]));
      const res = await api('PUT', {
        scripts: chunk.map((s) => ({
          id: s.id, title: s.title, text: s.text, deleted: !!s.deleted, baseUpdatedAt: s.updatedAt,
        })),
      });
      for (const remote of res.scripts) this.apply(remote, sentAt[remote.id] ?? null);
    }
    const res = await api('GET');
    for (const remote of res.scripts) this.apply(remote);
    if (!this.current) this.currentId = null;
  }
}
