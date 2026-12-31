// Storage adapter. Everything else in the app reads and writes through here,
// so the future browser extension only swaps this layer:
// in an extension page chrome.storage.local is used, on the web localStorage.

const PREFIX = 'tp:';
const extStore =
  typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local ? chrome.storage.local : null;

export async function load(key, fallback) {
  try {
    if (extStore) {
      const got = await extStore.get(PREFIX + key);
      return got[PREFIX + key] ?? fallback;
    }
    const raw = localStorage.getItem(PREFIX + key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export async function save(key, value) {
  try {
    if (extStore) await extStore.set({ [PREFIX + key]: value });
    else localStorage.setItem(PREFIX + key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
