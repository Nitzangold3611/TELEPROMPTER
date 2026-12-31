import { load, save } from './storage.js';
import { Prompter, countWords, formatTime } from './prompter.js';
import { STRINGS, LANGS, detectLang } from './i18n.js';
import { Library } from './library.js';
import * as auth from './auth.js';

const DEFAULTS = {
  wpm: 130, fontSize: 56, width: 70, lineHeight: 1.5, guidePos: 35, countdown: 3,
  mirrorH: false, mirrorV: false,
};
const UNITS = {
  wpm: (v) => T().wpmUnit(v), fontSize: (v) => `${v}px`, width: (v) => `${v}%`,
  lineHeight: (v) => Number(v).toFixed(1), guidePos: (v) => T().guideUnit(v),
  countdown: (v) => (Number(v) ? T().seconds(v) : T().none),
};
const T = () => STRINGS[settings.lang] || STRINGS.he;
const SYNC_EVERY = 20_000;

const $ = (id) => document.getElementById(id);
const authView = $('auth-view');
const editorView = $('editor-view');
const prompterView = $('prompter-view');
const scriptEl = $('script');
const titleEl = $('title');
const stage = $('stage');
const countdownEl = $('countdown');

let settings = { ...DEFAULTS };
let library = null;      // the signed-in user's scripts (or the local library)
let user = null;         // null in local mode
let cloud = false;       // accounts service found at this address
let pendingToken = null; // invitation or password-reset link being completed
let syncState = '';
let syncing = false;
let syncTimer = null;
let persistTimer = null;
let deleteArmed = null;
let countdownTimer = null;
let wakeLock = null;
let lastHud = '';

const prompter = new Prompter({ stage, text: $('text'), onTick: updateHud, onEnd: () => setPlaying(false) });

/* ---------- language and settings ---------- */

// Switches every interface text, the page direction and the arrow-key meaning.
function applyLanguage() {
  const t = T();
  document.documentElement.lang = settings.lang;
  document.documentElement.dir = LANGS[settings.lang].dir;
  document.title = `${t.title} NGQA`;
  for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = t[el.dataset.i18n];
  for (const el of document.querySelectorAll('[data-i18n-label]')) {
    el.title = t[el.dataset.i18nLabel];
    el.setAttribute('aria-label', t[el.dataset.i18nLabel]);
  }
  scriptEl.placeholder = t.placeholder;
  titleEl.placeholder = t.titlePh;
  titleEl.setAttribute('aria-label', t.titlePh);
  $('search').placeholder = t.search;
  $('search').setAttribute('aria-label', t.search);
  $('library').setAttribute('aria-label', t.libraryAria);
  $('settings').setAttribute('aria-label', t.settingsAria);
  const other = settings.lang === 'he' ? 'en' : 'he';
  for (const btn of document.querySelectorAll('.lang-btn')) {
    btn.textContent = LANGS[other].name;
    btn.lang = other;
  }
  $('keys').replaceChildren(...t.keys.map(([keys, text]) => {
    const li = document.createElement('li');
    keys.forEach((k) => {
      const kbd = document.createElement('kbd');
      kbd.textContent = k;
      li.append(kbd, ' ');
    });
    li.append(keys.length ? `– ${text}` : text);
    return li;
  }));
  $('save-state').textContent = '';
  $('auth-msg').textContent = '';
  if (pendingToken) $('password-intro').textContent = t[pendingToken.kind === 'invite' ? 'inviteIntro' : 'recoveryIntro'];
  disarmDelete();
  setSync(syncState);
  setPlayLabel(prompter.playing);
  lastHud = '';
  updateHud(prompter);
  if (library) renderLibrary();
}

function setPlayLabel(on) {
  $('toggle-btn').textContent = on ? '❚❚' : '▶';
  $('toggle-btn').setAttribute('aria-label', on ? T().pause : T().play);
}

function updateStats() {
  const words = countWords(scriptEl.value);
  $('stats').textContent = words
    ? T().stats(words, formatTime((words / settings.wpm) * 60), settings.wpm)
    : T().noScript;
  $('start').disabled = !words;
}

function applySettings() {
  for (const input of document.querySelectorAll('[data-setting]')) {
    const key = input.dataset.setting;
    if (input.type === 'checkbox') input.checked = settings[key];
    else input.value = settings[key];
    const out = document.querySelector(`output[data-for="${key}"]`);
    if (out) out.textContent = UNITS[key](settings[key]);
  }
  prompterView.style.setProperty('--fs', `${settings.fontSize}px`);
  prompterView.style.setProperty('--w', `${settings.width}%`);
  prompterView.style.setProperty('--lh', settings.lineHeight);
  prompterView.style.setProperty('--guide', `${settings.guidePos}%`);
  stage.classList.toggle('flip-h', settings.mirrorH);
  stage.classList.toggle('flip-v', settings.mirrorV);
  prompter.wpm = settings.wpm;
  prompter.guide = settings.guidePos / 100;
  if (!prompterView.hidden) prompter.layout();
  updateStats();
}

function setSetting(key, value) {
  const input = document.querySelector(`[data-setting="${key}"]`);
  if (input && input.type === 'range') value = Math.min(Number(input.max), Math.max(Number(input.min), value));
  settings[key] = value;
  applySettings();
  save('settings', settings);
}

document.querySelectorAll('[data-setting]').forEach((input) => {
  input.addEventListener('input', () => {
    setSetting(input.dataset.setting, input.type === 'checkbox' ? input.checked : Number(input.value));
  });
});

document.querySelectorAll('.lang-btn').forEach((btn) => btn.addEventListener('click', () => {
  const cur = library && library.current;
  const untouched = cur && cur.text === T().sample && cur.title === T().sampleTitle;
  settings.lang = settings.lang === 'he' ? 'en' : 'he';
  // Only the untouched sample follows the language, never the user's own text.
  if (untouched) {
    library.update(cur.id, { text: T().sample, title: T().sampleTitle });
    showCurrent();
    changed();
  }
  applyLanguage();
  applySettings();
  save('settings', settings);
}));

/* ---------- script library ---------- */

function showView(view) {
  for (const v of [authView, editorView, prompterView]) v.hidden = v !== view;
}

function showCurrent() {
  const cur = library.current;
  titleEl.value = cur ? cur.title : '';
  scriptEl.value = cur ? cur.text : '';
  updateStats();
}

function renderLibrary() {
  const t = T();
  const q = $('search').value.trim().toLowerCase();
  const items = library.list().filter((s) => !q || `${s.title}\n${s.text}`.toLowerCase().includes(q));
  $('script-list').replaceChildren(...items.map((s) => {
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.id = s.id;
    if (s.id === library.currentId) btn.setAttribute('aria-current', 'true');
    const name = document.createElement('strong');
    name.textContent = s.title || t.untitled;
    name.dir = 'auto';
    const meta = document.createElement('span');
    const words = countWords(s.text);
    meta.textContent = `${t.wordsShort(words)} · ${formatTime((words / settings.wpm) * 60)}`
      + (s.conflictOf ? ` · ${t.conflict}` : '');
    btn.append(name, meta);
    li.append(btn);
    return li;
  }));
  $('delete-script').disabled = !library.current;
}

function ensureCurrent() {
  if (library.current) return;
  const first = library.list()[0];
  if (first) library.currentId = first.id;
  else library.create(T().sampleTitle, T().sample);
}

// Called after every local change: save on this device now, sync shortly after.
function changed() {
  clearTimeout(persistTimer);
  persistTimer = setTimeout(async () => {
    const ok = await library.persist();
    $('save-state').textContent = ok ? (user ? '' : T().saved) : T().saveFailed;
    if (user) scheduleSync(1500);
  }, 400);
  if (user) setSync('pending');
}

scriptEl.addEventListener('input', () => {
  if (!library.current) library.create(titleEl.value, '');
  library.update(library.currentId, { text: scriptEl.value });
  updateStats();
  renderLibrary();
  changed();
});

titleEl.addEventListener('input', () => {
  if (!library.current) library.create('', scriptEl.value);
  library.update(library.currentId, { title: titleEl.value });
  renderLibrary();
  changed();
});

$('script-list').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-id]');
  if (!btn) return;
  library.currentId = btn.dataset.id;
  disarmDelete();
  showCurrent();
  renderLibrary();
  library.persist();
});

$('new-script').addEventListener('click', () => {
  library.create('', '');
  $('search').value = '';
  disarmDelete();
  showCurrent();
  renderLibrary();
  changed();
  titleEl.focus();
});

$('search').addEventListener('input', renderLibrary);

// Delete asks for a second press instead of a browser dialog.
function disarmDelete() {
  clearTimeout(deleteArmed);
  deleteArmed = null;
  $('delete-script').textContent = T().del;
  $('delete-script').classList.remove('danger');
}

$('delete-script').addEventListener('click', () => {
  if (!deleteArmed) {
    $('delete-script').textContent = T().delConfirm;
    $('delete-script').classList.add('danger');
    deleteArmed = setTimeout(disarmDelete, 4000);
    return;
  }
  disarmDelete();
  library.remove(library.currentId);
  ensureCurrent();
  showCurrent();
  renderLibrary();
  changed();
});

/* ---------- sync ---------- */

function setSync(state) {
  syncState = state;
  const el = $('sync-state');
  el.textContent = state ? T()[`sync_${state}`] : '';
  el.dataset.state = state;
}

function scheduleSync(delay) {
  clearTimeout(syncTimer);
  syncTimer = setTimeout(syncNow, delay);
}

async function syncNow() {
  if (!user || !library) return;
  if (syncing) return scheduleSync(1000);
  syncing = true;
  const lib = library;
  try {
    await lib.sync(auth.api);
    if (lib !== library) return; // signed out meanwhile
    await lib.persist();
    setSync(Object.values(lib.scripts).some((s) => s.dirty) ? 'pending' : 'synced');
    afterSync();
  } catch (e) {
    if (lib !== library) return;
    if (e.status === 401) return signOut();
    setSync(e.network || navigator.onLine === false ? 'offline' : 'error');
  } finally {
    syncing = false;
    if (user && lib === library) scheduleSync(document.hidden ? 5 * SYNC_EVERY : SYNC_EVERY);
  }
}

// Shows what arrived from another device, without touching text the user is typing
// and without changing the text on screen in the middle of a reading.
function afterSync() {
  ensureCurrent();
  if (prompterView.hidden) {
    const cur = library.current;
    if (!cur.dirty && (cur.text !== scriptEl.value || cur.title !== titleEl.value)) showCurrent();
  }
  renderLibrary();
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && user) scheduleSync(0);
  if (!document.hidden && prompter.playing) setPlaying(true);
});
window.addEventListener('online', () => user && scheduleSync(0));

/* ---------- accounts ---------- */

async function enter(account) {
  user = account;
  library = new Library(user ? user.id : 'local');
  await library.load();
  if (!user) { // carry over the single script kept by versions before the library existed
    const old = await load('script', null);
    if (old && !library.list().length) library.create('', old);
  }
  const fresh = !library.list().length;
  if (!(user && fresh)) ensureCurrent(); // a new device of an existing user waits for its scripts
  $('user-email').textContent = user ? user.email : T().localMode;
  $('logout').hidden = !user;
  showView(editorView);
  showCurrent();
  renderLibrary();
  applySettings();
  if (user) {
    setSync('pending');
    await syncNow();
    ensureCurrent();
    showCurrent();
    renderLibrary();
  } else {
    setSync('');
    library.persist();
  }
}

// Leaves nothing of the previous user on screen; their scripts stay stored under their own key.
function signOut() {
  clearTimeout(syncTimer);
  clearTimeout(persistTimer);
  auth.logout();
  user = null;
  library = null;
  scriptEl.value = '';
  titleEl.value = '';
  $('script-list').replaceChildren();
  $('user-email').textContent = '';
  $('text').replaceChildren();
  setSync('');
  showAuth();
}

function showAuth() {
  $('login-form').hidden = !!pendingToken;
  $('password-form').hidden = !pendingToken;
  if (pendingToken) $('password-intro').textContent = T()[pendingToken.kind === 'invite' ? 'inviteIntro' : 'recoveryIntro'];
  $('login-password').value = '';
  showView(authView);
}

$('logout').addEventListener('click', async () => {
  if (library) { // send unsaved work before leaving
    await library.persist();
    await library.sync(auth.api).then(() => library.persist()).catch(() => {});
  }
  signOut();
});

$('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = $('login-email').value.trim();
  const password = $('login-password').value;
  if (!email || !password) return void ($('auth-msg').textContent = T().loginMissing);
  $('auth-msg').textContent = '';
  try {
    await enter(await auth.login(email, password));
  } catch (err) {
    $('auth-msg').textContent = err.network ? T().sync_offline : T().loginFailed;
  }
});

$('forgot').addEventListener('click', async () => {
  const email = $('login-email').value.trim();
  if (!email) return void ($('auth-msg').textContent = T().forgotNeedsEmail);
  await auth.recover(email).catch(() => {});
  $('auth-msg').textContent = T().recoverSent; // same answer whether or not the address exists
});

$('password-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const password = $('new-password').value;
  if (password.length < 8) return void ($('auth-msg').textContent = T().passwordShort);
  try {
    const account = await auth.setPassword(pendingToken.kind, pendingToken.token, password);
    pendingToken = null;
    $('new-password').value = '';
    await enter(account);
  } catch (err) {
    $('auth-msg').textContent = err.network ? T().sync_offline : T().linkExpired;
  }
});

// Invitation and password-reset mails link to the site with the token after the #.
function readLinkToken() {
  const m = location.hash.match(/^#(invite|recovery)_token=([\w-]+)/);
  if (!m) return null;
  history.replaceState(null, '', location.pathname);
  return { kind: m[1], token: m[2] };
}

/* ---------- prompter ---------- */

$('start').addEventListener('click', openPrompter);

function openPrompter() {
  showView(prompterView);
  prompter.setScript(scriptEl.value);
  startWithCountdown();
}

function closePrompter() {
  cancelCountdown();
  prompter.pause();
  setPlaying(false);
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  showView(editorView);
  afterSync();
  $('start').focus();
}

function cancelCountdown() {
  clearInterval(countdownTimer);
  countdownTimer = null;
  countdownEl.hidden = true;
}

function startWithCountdown() {
  cancelCountdown();
  let left = settings.countdown;
  if (!left) return play();
  countdownEl.textContent = left;
  countdownEl.hidden = false;
  countdownTimer = setInterval(() => {
    left -= 1;
    if (left <= 0) {
      cancelCountdown();
      play();
    } else {
      countdownEl.textContent = left;
    }
  }, 1000);
}

function play() {
  prompter.play();
  setPlaying(prompter.playing);
}

function toggle() {
  if (countdownTimer) return cancelCountdown();
  if (prompter.finished) return restart();
  prompter.toggle();
  setPlaying(prompter.playing);
}

function restart() {
  prompter.restart();
  setPlaying(false);
  startWithCountdown();
}

async function setPlaying(on) {
  prompterView.classList.toggle('playing', on);
  setPlayLabel(on);
  // Keep the screen awake while reading; not supported everywhere, so failures are ignored.
  try {
    if (on && !wakeLock && navigator.wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } else if (!on && wakeLock) {
      await wakeLock.release();
      wakeLock = null;
    }
  } catch { /* no wake lock */ }
}

function updateHud(p) {
  const text = T().hudTime(formatTime(p.elapsed), formatTime(p.remaining));
  if (text !== lastHud) {
    lastHud = text;
    $('hud-time').textContent = text;
  }
  $('hud-wpm').textContent = T().hudWpm(settings.wpm);
}

function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  else if (prompterView.requestFullscreen) prompterView.requestFullscreen().catch(() => {});
}

const ACTIONS = {
  toggle,
  restart,
  slower: () => setSetting('wpm', settings.wpm - 5),
  faster: () => setSetting('wpm', settings.wpm + 5),
  fullscreen: toggleFullscreen,
  exit: closePrompter,
};

$('hud').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-act]');
  if (!btn) return;
  ACTIONS[btn.dataset.act]();
  btn.blur(); // so the space bar keeps meaning play/pause, not "press this button again"
});

document.addEventListener('keydown', (e) => {
  if (prompterView.hidden || e.ctrlKey || e.metaKey || e.altKey) return;
  const rtl = LANGS[settings.lang].dir === 'rtl';
  const mirror = () => setSetting('mirrorH', !settings.mirrorH);
  const map = {
    ' ': toggle, PageDown: toggle,
    PageUp: () => prompter.seekSeconds(-5),
    // "Back" is the arrow that points to where the text came from in the interface language.
    ArrowRight: () => prompter.seekSeconds(rtl ? -5 : 5),
    ArrowLeft: () => prompter.seekSeconds(rtl ? 5 : -5),
    ArrowUp: ACTIONS.faster, ArrowDown: ACTIONS.slower,
    '+': () => setSetting('fontSize', settings.fontSize + 4),
    '=': () => setSetting('fontSize', settings.fontSize + 4),
    '-': () => setSetting('fontSize', settings.fontSize - 4),
    Home: restart, r: restart, R: restart, 'ר': restart,
    m: mirror, M: mirror, 'צ': mirror,
    f: toggleFullscreen, F: toggleFullscreen, 'כ': toggleFullscreen,
    Escape: closePrompter,
  };
  const fn = map[e.key];
  if (!fn) return;
  e.preventDefault();
  fn();
});

// Tap = play/pause, drag = nudge the text. Vertical direction follows the mirror setting.
let drag = null;
stage.addEventListener('pointerdown', (e) => {
  drag = { y: e.clientY, moved: 0 };
  stage.setPointerCapture(e.pointerId);
});
stage.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const dy = e.clientY - drag.y;
  drag.y = e.clientY;
  drag.moved += Math.abs(dy);
  if (drag.moved > 8) prompter.seekPx(settings.mirrorV ? dy : -dy);
});
stage.addEventListener('pointerup', () => {
  if (drag && drag.moved <= 8) toggle();
  drag = null;
});
stage.addEventListener('pointercancel', () => { drag = null; });
stage.addEventListener('wheel', (e) => {
  e.preventDefault();
  prompter.seekPx(e.deltaY);
}, { passive: false });

window.addEventListener('resize', () => { if (!prompterView.hidden) prompter.layout(); });

/* ---------- boot ---------- */

(async function init() {
  settings = { ...DEFAULTS, lang: detectLang(), ...(await load('settings', {})) };
  if (!STRINGS[settings.lang]) settings.lang = 'he';
  applyLanguage();
  applySettings();

  cloud = await auth.available();
  if (!cloud) return enter(null); // local mode: one library on this device, no sign-in

  pendingToken = readLinkToken();
  const account = pendingToken ? null : await auth.restore();
  if (account) await enter(account);
  else showAuth();
})();
