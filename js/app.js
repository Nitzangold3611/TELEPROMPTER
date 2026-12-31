import { load, save } from './storage.js';
import { Prompter, countWords, formatTime } from './prompter.js';

const DEFAULTS = {
  wpm: 130, fontSize: 56, width: 70, lineHeight: 1.5, guidePos: 35, countdown: 3,
  mirrorH: false, mirrorV: false,
};
const UNITS = {
  wpm: (v) => `${v} מילים לדקה`, fontSize: (v) => `${v}px`, width: (v) => `${v}%`,
  lineHeight: (v) => Number(v).toFixed(1), guidePos: (v) => `${v}% מלמעלה`,
  countdown: (v) => (Number(v) ? `${v} שניות` : 'בלי'),
};
const SAMPLE = `[שקף 1]
שלום וברוכים הבאים לשיעור. זהו תסריט לדוגמה, אפשר למחוק אותו ולהדביק תסריט משלכם.

[שקף 2]
הטקסט נגלל בקצב קבוע לפי מילים לדקה. מונחים באנגלית כמו ISTQB, Test Case או Prompt נשארים במקומם בתוך המשפט.

[הפסקה]
סימוני במה בסוגריים מרובעים מוצגים בצבע אחר, ולא נספרים בהערכת הזמן.`;

const $ = (id) => document.getElementById(id);
const editorView = $('editor-view');
const prompterView = $('prompter-view');
const scriptEl = $('script');
const stage = $('stage');
const countdownEl = $('countdown');

let settings = { ...DEFAULTS };
let countdownTimer = null;
let wakeLock = null;
let lastHud = '';

const prompter = new Prompter({ stage, text: $('text'), onTick: updateHud, onEnd: () => setPlaying(false) });

/* ---------- editor ---------- */

function updateStats() {
  const words = countWords(scriptEl.value);
  $('stats').textContent = words
    ? `${words} מילים · כ-${formatTime((words / settings.wpm) * 60)} דקות ב-${settings.wpm} מילים לדקה`
    : 'אין עדיין תסריט';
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

let saveTimer = null;
scriptEl.addEventListener('input', () => {
  updateStats();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    const ok = await save('script', scriptEl.value);
    $('save-state').textContent = ok ? 'נשמר במכשיר הזה' : 'השמירה נכשלה – כדאי להעתיק את הטקסט לגיבוי';
  }, 400);
});

document.querySelectorAll('[data-setting]').forEach((input) => {
  input.addEventListener('input', () => {
    setSetting(input.dataset.setting, input.type === 'checkbox' ? input.checked : Number(input.value));
  });
});

$('start').addEventListener('click', openPrompter);

/* ---------- prompter ---------- */

function openPrompter() {
  editorView.hidden = true;
  prompterView.hidden = false;
  prompter.setScript(scriptEl.value);
  startWithCountdown();
}

function closePrompter() {
  cancelCountdown();
  prompter.pause();
  setPlaying(false);
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  prompterView.hidden = true;
  editorView.hidden = false;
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
  $('toggle-btn').textContent = on ? '❚❚' : '▶';
  $('toggle-btn').setAttribute('aria-label', on ? 'עצור' : 'התחל');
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
  const text = `${formatTime(p.elapsed)} / נותרו ${formatTime(p.remaining)}`;
  if (text !== lastHud) {
    lastHud = text;
    $('hud-time').textContent = text;
  }
  $('hud-wpm').textContent = `${settings.wpm} מ״ד`;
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
  const map = {
    ' ': toggle, PageDown: toggle,
    PageUp: () => prompter.seekSeconds(-5),
    ArrowRight: () => prompter.seekSeconds(-5),
    ArrowLeft: () => prompter.seekSeconds(5),
    ArrowUp: ACTIONS.faster, ArrowDown: ACTIONS.slower,
    '+': () => setSetting('fontSize', settings.fontSize + 4),
    '=': () => setSetting('fontSize', settings.fontSize + 4),
    '-': () => setSetting('fontSize', settings.fontSize - 4),
    Home: restart, r: restart, R: restart, 'ר': restart,
    m: () => setSetting('mirrorH', !settings.mirrorH), M: () => setSetting('mirrorH', !settings.mirrorH),
    'צ': () => setSetting('mirrorH', !settings.mirrorH),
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
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && prompter.playing) setPlaying(true);
});

/* ---------- boot ---------- */

(async function init() {
  settings = { ...DEFAULTS, ...(await load('settings', {})) };
  scriptEl.value = await load('script', SAMPLE);
  applySettings();
})();
