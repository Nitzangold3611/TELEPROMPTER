// Scrolling engine. No dependency on the editor UI or on storage,
// so it can run unchanged inside an extension page, side panel or overlay.

const CUE = /\[[^\]\n]{1,60}\]/g; // stage directions: [שקף 3], [הפסקה]
const HEBREW = /[\u0590-\u05FF]/;

export function countWords(src) {
  return src.replace(CUE, ' ').split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

export function formatTime(seconds) {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function renderScript(el, src) {
  el.replaceChildren();
  const scriptIsHebrew = HEBREW.test(src);
  for (const line of src.split('\n')) {
    const p = document.createElement('p');
    if (!line.trim()) {
      p.className = 'gap';
    } else {
      // Direction by content, not by first character: a Hebrew sentence that
      // opens with "ISTQB" must still be right-to-left.
      const plain = line.replace(CUE, '');
      p.dir = HEBREW.test(plain) || (scriptIsHebrew && !/[A-Za-z]/.test(plain)) ? 'rtl' : 'ltr';
      let last = 0;
      for (const m of line.matchAll(CUE)) {
        if (m.index > last) p.append(line.slice(last, m.index));
        const cue = document.createElement('span');
        cue.className = 'cue';
        cue.textContent = m[0].slice(1, -1);
        p.append(cue);
        last = m.index + m[0].length;
      }
      if (last < line.length) p.append(line.slice(last));
    }
    el.append(p);
  }
}

export class Prompter {
  constructor({ stage, text, onTick, onEnd }) {
    this.stage = stage;
    this.text = text;
    this.onTick = onTick;
    this.onEnd = onEnd;
    this.wpm = 130;
    this.guide = 0.35;
    this.words = 0;
    this.height = 0;
    this.offset = 0;
    this.elapsed = 0;
    this.playing = false;
    this._frame = this._frame.bind(this);
  }

  setScript(src) {
    renderScript(this.text, src);
    this.words = countWords(src);
    this.offset = 0;
    this.elapsed = 0;
    this.height = 0;
    this.layout();
  }

  // Re-measure after a font, width or window change, keeping the reading position.
  layout() {
    const ratio = this.height ? this.offset / this.height : 0;
    this.height = this.text.offsetHeight;
    this.lineY = this.stage.clientHeight * this.guide;
    this.offset = ratio * this.height;
    this.render();
  }

  // Constant speed derived from words per minute, so the estimated lesson length holds.
  get pxPerSec() {
    const duration = (this.words / this.wpm) * 60;
    return duration > 0 ? this.height / duration : 0;
  }

  get remaining() {
    const v = this.pxPerSec;
    return v ? Math.max(0, (this.height - this.offset) / v) : 0;
  }

  get finished() {
    return this.height > 0 && this.offset >= this.height;
  }

  render() {
    this.text.style.transform = `translate3d(0, ${(this.lineY - this.offset).toFixed(2)}px, 0)`;
    if (this.onTick) this.onTick(this);
  }

  play() {
    if (this.playing || this.finished || !this.pxPerSec) return;
    this.playing = true;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this._frame);
    if (this.onTick) this.onTick(this);
  }

  pause() {
    if (!this.playing) return;
    this.playing = false;
    cancelAnimationFrame(this.raf);
    if (this.onTick) this.onTick(this);
  }

  toggle() {
    if (this.playing) this.pause();
    else this.play();
  }

  seekPx(delta) {
    this.offset = Math.min(this.height, Math.max(0, this.offset + delta));
    this.render();
  }

  seekSeconds(seconds) {
    this.seekPx(seconds * this.pxPerSec);
  }

  restart() {
    this.pause();
    this.offset = 0;
    this.elapsed = 0;
    this.render();
  }

  _frame(now) {
    if (!this.playing) return;
    const dt = Math.min(0.25, (now - this.last) / 1000);
    this.last = now;
    this.offset += dt * this.pxPerSec;
    this.elapsed += dt;
    if (this.offset >= this.height) {
      this.offset = this.height;
      this.playing = false;
      this.render();
      if (this.onEnd) this.onEnd(this);
      return;
    }
    this.render();
    this.raf = requestAnimationFrame(this._frame);
  }
}
