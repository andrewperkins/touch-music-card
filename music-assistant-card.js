// Music Assistant Card for Home Assistant
//
// A compact now-playing card with player tabs, artwork, seek bar, controls,
// volume slider, Up next and a programmable Browse button. Everything is set
// up from the visual card editor. UI and interaction adapted from the Kiosk
// Satellite Music card (MIT, Andrew Perkins).

const DEFAULT_COLORS = ['#3d1a27', '#121b32', '#214674'];
const CARD_VERSION = '1.0.0';

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const num = (value, fallback) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};
const esc = (value) => String(value == null ? '' : value)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const formatTime = (seconds) => {
  const total = Math.max(0, Math.floor(num(seconds, 0)));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const two = (v) => String(v).padStart(2, '0');
  if (h > 0) return `${h}:${two(m)}:${two(s)}`;
  return `${m}:${two(s)}`;
};

const artistsText = (artists) => {
  if (Array.isArray(artists)) {
    return artists.map((a) => (a && typeof a === 'object' ? a.name : a)).filter(Boolean).join(', ');
  }
  return typeof artists === 'string' ? artists : '';
};

const hex = (rgb) => '#' + rgb.map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const scale = (a, f) => a.map((v) => v * f);

// Colors of a palette for the card background, matching the Kiosk Satellite card.
const paletteToGradient = (palette) => {
  if (!palette || !Array.isArray(palette.dark)) return null;
  const dark = palette.dark;
  const accent = Array.isArray(palette.accent) ? palette.accent : dark;
  return [hex(mix(dark, accent, 0.42)), hex(scale(dark, 0.72)), hex(mix(dark, accent, 0.25))];
};

const rgbToHsl = ([r, g, b]) => {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break;
      case g: h = (b - r) / d + 2; break;
      default: h = (r - g) / d + 4;
    }
    h *= 60;
  }
  return [h, s, l];
};

const hslToRgb = ([h, s, l]) => {
  h = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0, g = 0, b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
};

// Derive a dark base and a vivid accent from the sampled artwork pixels.
const paletteFromPixels = (pixels) => {
  if (!pixels.length) return null;
  let data = pixels.slice();
  const lum = (p) => 0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2];
  const sat = (p) => Math.max(p[0], p[1], p[2]) - Math.min(p[0], p[1], p[2]);

  const byDark = data.slice().sort((a, b) => lum(a) - lum(b));
  const darkSlice = byDark.slice(0, Math.max(1, Math.floor(byDark.length * 0.35)));
  const average = (list) => {
    const sum = list.reduce((acc, p) => [acc[0] + p[0], acc[1] + p[1], acc[2] + p[2]], [0, 0, 0]);
    return sum.map((v) => v / Math.max(1, list.length));
  };
  let dark = average(darkSlice);
  // Keep the base dark enough for white text.
  if (lum(dark) > 85) dark = scale(dark, 65 / lum(dark));

  const candidates = data.filter((p) => {
    const l = lum(p), s = sat(p);
    return l > 35 && l < 235 && s > 22;
  }).sort((a, b) => (sat(b) * (0.4 + lum(b) / 255)) - (sat(a) * (0.4 + lum(a) / 255)));
  const accentList = candidates.length
    ? candidates.slice(0, Math.max(1, Math.floor(candidates.length * 0.18)))
    : data.slice().sort((a, b) => lum(b) - lum(a)).slice(0, Math.max(1, Math.floor(data.length * 0.12)));
  const rawAccent = average(accentList);
  const [h, s, l] = rgbToHsl(rawAccent);
  const accent = hslToRgb([h, clamp(s * 1.35 + 0.08, 0, 1), clamp(l, 0.38, 0.68)]);

  return paletteToGradient({ dark, accent });
};

const STYLE = `
:host {
  display: block;
  container-type: inline-size;
}
.wrap {
  position: relative;
  height: var(--mac-height, 480px);
  min-height: 300px;
  border-radius: var(--ha-card-border-radius, var(--ha-border-radius, 20px));
  overflow: hidden;
  color: #fff;
  font-family: var(--primary-font-family, var(--paper-font-body1_-_font-family, system-ui, -apple-system, sans-serif));
  background: #121b32;
  box-shadow: var(--ha-card-box-shadow, none);
  -webkit-font-smoothing: antialiased;
}
.bg {
  position: absolute;
  inset: 0;
  background: linear-gradient(135deg, ${DEFAULT_COLORS[0]}, ${DEFAULT_COLORS[1]}, ${DEFAULT_COLORS[2]});
  opacity: 0;
  transition: opacity .6s ease;
  pointer-events: none;
}
.bg.a { opacity: 1; }
.bg.b { opacity: 0; }
.content {
  position: relative;
  height: 100%;
  display: flex;
  gap: 20px;
  padding: 20px;
  box-sizing: border-box;
}
.wrap.empty .content { visibility: hidden; }
.main {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.tabs {
  display: flex;
  gap: 4px;
  padding: 4px;
  border-radius: 14px;
  background: rgba(255,255,255,.07);
  flex: 0 0 auto;
}
.tabs.hidden { display: none; }
.tab {
  flex: 1 1 0;
  min-width: 0;
  padding: 9px 10px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: rgba(255,255,255,.58);
  font: inherit;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  transition: background .18s ease, color .18s ease;
}
.tab:hover { color: #fff; }
.tab.active { background: rgba(255,255,255,.18); color: #fff; }
.tab:focus-visible { outline: 2px solid rgba(255,255,255,.75); outline-offset: 1px; }
.player {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  text-align: center;
}
.art-wrap {
  width: clamp(84px, min(17.5cqw, calc(var(--mac-height, 480px) - 345px)), 176px);
  aspect-ratio: 1;
  flex: 0 0 auto;
  border-radius: 14px;
  overflow: hidden;
  background: rgba(255,255,255,.08);
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 10px 26px rgba(0,0,0,.28);
}
.art { width: 100%; height: 100%; object-fit: cover; display: none; }
.art.loaded { display: block; }
.art-fallback { display: flex; align-items: center; justify-content: center; }
.art-fallback ha-icon { --mdc-icon-size: 52px; color: rgba(255,255,255,.35); }
.art-wrap.has-art .art-fallback { display: none; }
.title {
  margin-top: 10px;
  max-width: 100%;
  font-size: 24px;
  line-height: 1.2;
  font-weight: 600;
  letter-spacing: -.2px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.subtitle {
  max-width: 100%;
  min-height: 16px;
  font-size: 13px;
  color: rgba(255,255,255,.64);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.progress-row { display: flex; flex-direction: column; gap: 4px; flex: 0 0 auto; }
.progress-row.hidden { display: none; }
.times {
  display: flex;
  justify-content: space-between;
  font-size: 13px;
  color: rgba(255,255,255,.62);
  font-variant-numeric: tabular-nums;
}
input[type=range] {
  -webkit-appearance: none;
  appearance: none;
  width: 100%;
  height: 24px;
  margin: 0;
  padding: 0;
  background: transparent;
  cursor: pointer;
  --pct: 0%;
}
input[type=range]::-webkit-slider-runnable-track {
  height: 6px;
  border-radius: 3px;
  background: linear-gradient(to right, #fff 0%, #fff var(--pct), rgba(255,255,255,.3) var(--pct), rgba(255,255,255,.3) 100%);
}
input[type=range]::-webkit-slider-thumb {
  -webkit-appearance: none;
  width: 14px;
  height: 14px;
  margin-top: -4px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 0 0 2px rgba(0,0,0,.12);
}
input[type=range].volume { height: 28px; }
input[type=range].volume::-webkit-slider-runnable-track { height: 8px; border-radius: 4px; }
input[type=range].volume::-webkit-slider-thumb {
  width: 24px;
  height: 24px;
  margin-top: -8px;
  box-shadow: 0 1px 4px rgba(0,0,0,.35);
}
input[type=range]::-moz-range-track { height: 6px; border-radius: 3px; background: rgba(255,255,255,.3); }
input[type=range]::-moz-range-progress { height: 6px; border-radius: 3px; background: #fff; }
input[type=range]::-moz-range-thumb { width: 14px; height: 14px; border: 0; border-radius: 50%; background: #fff; }
input[type=range].volume::-moz-range-progress { height: 8px; border-radius: 4px; }
input[type=range].volume::-moz-range-track { height: 8px; border-radius: 4px; }
input[type=range].volume::-moz-range-thumb { width: 24px; height: 24px; }
input[type=range]:disabled { opacity: .35; cursor: default; }
.controls {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 20px;
  flex: 0 0 auto;
}
.icon-btn, .vol-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: rgba(255,255,255,.56);
  cursor: pointer;
  transition: background .15s ease, color .15s ease, transform .08s ease;
}
.icon-btn { width: 48px; height: 48px; }
.icon-btn ha-icon { --mdc-icon-size: 28px; }
.icon-btn:hover { color: #fff; background: rgba(255,255,255,.08); }
.icon-btn.on { color: #fff; }
.play-btn {
  width: 72px;
  height: 72px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: 50%;
  background: #fff;
  color: #12203a;
  cursor: pointer;
  transition: transform .08s ease, opacity .15s ease;
}
.play-btn ha-icon { --mdc-icon-size: 38px; }
button:active { transform: scale(.94); }
button:focus-visible { outline: 2px solid rgba(255,255,255,.8); outline-offset: 2px; }
button:disabled { opacity: .35; cursor: default; }
.volume-row {
  display: flex;
  align-items: center;
  gap: 12px;
  flex: 0 0 auto;
}
.volume-row.hidden { display: none; }
.volume-row .volume { flex: 1 1 auto; }
.vol-btn { width: 44px; height: 44px; background: rgba(255,255,255,.08); color: rgba(255,255,255,.8); }
.vol-btn ha-icon { --mdc-icon-size: 24px; }
.vol-btn:hover { background: rgba(255,255,255,.16); color: #fff; }
.sidebar {
  width: clamp(180px, 28%, 248px);
  flex: 0 0 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.sidebar.hidden { display: none; }
.side-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.up-next-label {
  font-size: 11px;
  font-weight: 700;
  letter-spacing: .08em;
  color: rgba(255,255,255,.7);
}
.browse {
  border: 0;
  border-radius: 999px;
  padding: 8px 16px;
  background: rgba(255,255,255,.12);
  color: #fff;
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  max-width: 140px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  transition: background .15s ease;
}
.browse:hover { background: rgba(255,255,255,.22); }
.browse[hidden] { display: none; }
.next-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  overflow: hidden;
}
.next-item {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-width: 0;
  padding: 8px;
  border: 0;
  border-radius: 10px;
  background: rgba(255,255,255,.07);
  color: #fff;
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background .15s ease;
}
.next-item:hover { background: rgba(255,255,255,.13); }
.next-thumb {
  width: 42px;
  height: 42px;
  flex: 0 0 auto;
  border-radius: 6px;
  overflow: hidden;
  background: rgba(255,255,255,.08);
  display: flex;
  align-items: center;
  justify-content: center;
}
.next-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
.next-thumb ha-icon { --mdc-icon-size: 20px; color: rgba(255,255,255,.35); }
.next-meta { min-width: 0; display: flex; flex-direction: column; gap: 1px; }
.next-title {
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.next-artist {
  font-size: 11px;
  color: rgba(255,255,255,.64);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.next-empty {
  font-size: 13px;
  color: rgba(255,255,255,.5);
}
.next-empty[hidden] { display: none; }
.error {
  margin-top: auto;
  font-size: 11px;
  line-height: 1.35;
  color: #ffb4b4;
  overflow-wrap: anywhere;
}
.error[hidden] { display: none; }
.wrap.no-up-next .player { justify-content: center; }
@container (max-width: 520px) {
  .content { gap: 14px; padding: 16px; }
  .sidebar { width: clamp(150px, 36%, 185px); }
  .title { font-size: 20px; }
  .next-item { padding: 6px; gap: 8px; }
  .next-thumb { width: 34px; height: 34px; }
  .controls { gap: 8px; }
  .icon-btn { width: 42px; height: 42px; }
  .icon-btn ha-icon { --mdc-icon-size: 24px; }
  .play-btn { width: 62px; height: 62px; }
  .play-btn ha-icon { --mdc-icon-size: 32px; }
  .vol-btn { width: 38px; height: 38px; }
}
`;

class MusicAssistantCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._hass = null;
    this._config = null;
    this._built = false;
    this._selected = '';
    this._queue = null;
    this._nextItems = [];
    this._queueSeq = 0;
    this._queueError = '';
    this._error = '';
    this._errorTimer = null;
    this._queueTimer = null;
    this._progressTimer = null;
    this._pollTimer = null;
    this._lastTrackKey = '';
    this._queueKey = '';
    this._bgActive = 'a';
    this._currentBg = DEFAULT_COLORS;
    this._paletteCache = new Map();
    this._palettePending = new Map();
    this._paletteGen = 0;
    this._paletteUrl = '';
    this._tabsKey = '';
    this._seeking = false;
    this._volumeDragging = false;
    this._queueFetchedAt = 0;
    this._lastPosEntity = '';
    this._lastPosValue = 0;
    this._lastPosAt = 0;
    this._volumeCache = new Map();
    this._updateBound = false;
  }

  static getConfigElement() {
    return document.createElement('music-assistant-card-editor');
  }

  static getStubConfig() {
    return {
      players: [],
      height: 480,
      show_volume: true,
      volume_step: 5,
      show_up_next: true,
      up_next_count: 4,
      use_artwork_colors: true,
      browse_label: 'Browse',
    };
  }

  setConfig(config) {
    if (!config || typeof config !== 'object') throw new Error('Invalid configuration');
    if (config.players != null && !Array.isArray(config.players)) {
      throw new Error('music-assistant-card: "players" must be a list');
    }
    const players = [];
    for (const raw of config.players || []) {
      if (typeof raw === 'string') {
        if (raw.trim()) players.push({ entity: raw.trim(), name: '' });
      } else if (raw && typeof raw === 'object' && typeof raw.entity === 'string' && raw.entity.trim()) {
        players.push({ entity: raw.entity.trim(), name: raw.name ? String(raw.name) : '' });
      }
    }
    const height = clamp(num(config.height, 480), 300, 1200);
    const cfg = {
      players,
      height,
      show_volume: config.show_volume !== false,
      volume_step: clamp(num(config.volume_step, 5), 1, 25),
      show_up_next: config.show_up_next !== false,
      up_next_count: clamp(Math.round(num(config.up_next_count, 4)), 1, 10),
      use_artwork_colors: config.use_artwork_colors !== false,
      browse_label: config.browse_label == null ? 'Browse' : String(config.browse_label),
      browse_action: config.browse_action && typeof config.browse_action === 'object'
        ? config.browse_action : null,
      default_player: typeof config.default_player === 'string' ? config.default_player.trim() : '',
    };
    const previousSelected = this._selected;
    const stillThere = players.some((p) => p.entity === previousSelected);
    if (!stillThere) {
      this._selected = players.some((p) => p.entity === cfg.default_player)
        ? cfg.default_player : (players[0]?.entity || '');
      this._queue = null;
      this._nextItems = [];
      this._queueError = '';
      this._lastTrackKey = '';
      this._lastPosEntity = '';
      this._queueFetchedAt = 0;
    }
    this._config = cfg;
    this._tabsKey = '';
    if (!this._built) this._build();
    this._applyConfig();
    if (this._hass) {
      this._renderAll();
      this._scheduleQueueRefresh(0);
    }
  }

  set hass(hass) {
    const previous = this._hass;
    this._hass = hass;
    if (!this._config || !this._built) return;
    if (!previous) {
      this._renderAll();
      this._scheduleQueueRefresh(0);
      return;
    }
    const entity = this._selected;
    const prevState = previous.states?.[entity];
    const nextState = hass.states?.[entity];
    if (prevState !== nextState) {
      this._updateState();
      const key = this._trackKey(nextState);
      if (key !== this._lastTrackKey) {
        this._lastTrackKey = key;
        this._scheduleQueueRefresh(250);
      }
      this._updatePalette();
    }
  }

  connectedCallback() {
    this._updateBound = true;
    this._progressTimer = setInterval(() => this._updateProgress(), 250);
    this._pollTimer = setInterval(() => {
      if (document.visibilityState !== 'hidden') this._refreshQueue(this._selected);
    }, 12000);
  }

  disconnectedCallback() {
    this._updateBound = false;
    clearInterval(this._progressTimer);
    clearInterval(this._pollTimer);
    clearTimeout(this._queueTimer);
    clearTimeout(this._errorTimer);
  }

  getCardSize() {
    const h = this._config?.height || 480;
    return Math.ceil((h + 24) / 50);
  }

  _build() {
    this.shadowRoot.innerHTML = `<style>${STYLE}</style>
      <div class="wrap empty">
        <div class="bg a"></div>
        <div class="bg b"></div>
        <div class="content">
          <div class="main">
            <div class="tabs" role="tablist"></div>
            <div class="player">
              <div class="art-wrap">
                <img class="art" alt="">
                <div class="art-fallback"><ha-icon icon="mdi:music"></ha-icon></div>
              </div>
              <div class="title">Nothing playing</div>
              <div class="subtitle"></div>
            </div>
            <div class="progress-row">
              <input class="seek" type="range" min="0" max="100" step="0.1" value="0" aria-label="Seek">
              <div class="times"><span class="pos">0:00</span><span class="dur">0:00</span></div>
            </div>
            <div class="controls">
              <button class="icon-btn shuffle" type="button" data-act="shuffle" aria-label="Shuffle"><ha-icon icon="mdi:shuffle"></ha-icon></button>
              <button class="icon-btn" type="button" data-act="prev" aria-label="Previous track"><ha-icon icon="mdi:skip-previous"></ha-icon></button>
              <button class="play-btn" type="button" data-act="pp" aria-label="Play"><ha-icon icon="mdi:play"></ha-icon></button>
              <button class="icon-btn" type="button" data-act="next" aria-label="Next track"><ha-icon icon="mdi:skip-next"></ha-icon></button>
              <button class="icon-btn repeat" type="button" data-act="repeat" aria-label="Repeat"><ha-icon icon="mdi:repeat"></ha-icon></button>
            </div>
            <div class="volume-row">
              <button class="vol-btn" type="button" data-act="vol-down" aria-label="Volume down"><ha-icon icon="mdi:volume-low"></ha-icon></button>
              <input class="volume" type="range" min="0" max="100" step="1" value="50" aria-label="Volume">
              <button class="vol-btn" type="button" data-act="vol-up" aria-label="Volume up"><ha-icon icon="mdi:volume-high"></ha-icon></button>
            </div>
          </div>
          <aside class="sidebar">
            <div class="side-head">
              <span class="up-next-label">UP NEXT</span>
              <button class="browse" type="button"><span class="browse-label">Browse</span></button>
            </div>
            <div class="next-list"></div>
            <div class="next-empty">Nothing up next</div>
            <div class="error" hidden></div>
          </aside>
        </div>
      </div>`;
    const $ = (sel) => this.shadowRoot.querySelector(sel);
    this._els = {
      wrap: $('.wrap'),
      bgA: $('.bg.a'),
      bgB: $('.bg.b'),
      tabs: $('.tabs'),
      artWrap: $('.art-wrap'),
      art: $('.art'),
      title: $('.title'),
      subtitle: $('.subtitle'),
      progressRow: $('.progress-row'),
      seek: $('.seek'),
      pos: $('.pos'),
      dur: $('.dur'),
      controls: $('.controls'),
      pp: $('.play-btn'),
      ppIcon: $('.play-btn ha-icon'),
      shuffle: $('.shuffle'),
      repeat: $('.repeat'),
      volumeRow: $('.volume-row'),
      volume: $('.volume'),
      sidebar: $('.sidebar'),
      browse: $('.browse'),
      browseLabel: $('.browse-label'),
      nextList: $('.next-list'),
      nextEmpty: $('.next-empty'),
      error: $('.error'),
    };
    this._built = true;

    const artImg = this._els.art;
    artImg.addEventListener('load', () => {
      artImg.classList.add('loaded');
      this._els.artWrap.classList.add('has-art');
    });
    artImg.addEventListener('error', () => {
      artImg.classList.remove('loaded');
      this._els.artWrap.classList.remove('has-art');
    });

    const root = this.shadowRoot;
    root.addEventListener('click', (ev) => {
      const tab = ev.target.closest?.('.tab');
      if (tab) { this._selectPlayer(tab.dataset.entity); return; }
      const next = ev.target.closest?.('.next-item');
      if (next) { this._playNextItem(Number(next.dataset.index)); return; }
      if (ev.target.closest?.('.browse')) { this._runBrowseAction(); return; }
      const act = ev.target.closest?.('[data-act]');
      if (act) this._handleAction(act.dataset.act);
    });
    this._els.seek.addEventListener('input', () => {
      this._seeking = true;
      const max = num(this._els.seek.max, 0);
      const value = num(this._els.seek.value, 0);
      this._els.seek.style.setProperty('--pct', `${max > 0 ? (value / max) * 100 : 0}%`);
      this._els.pos.textContent = formatTime(value);
    });
    this._els.seek.addEventListener('change', () => {
      const value = Math.max(0, num(this._els.seek.value, 0));
      this._seeking = false;
      this._lastPosEntity = '';
      this._callEntityService('media_player', 'media_seek', { seek_position: value });
      this._scheduleQueueRefresh(500);
    });
    for (const evt of ['pointerup', 'pointercancel', 'touchend', 'touchcancel', 'blur']) {
      this._els.seek.addEventListener(evt, () => {
        if (!this._seeking) return;
        // Some touch browsers skip change after a cancelled drag.
        setTimeout(() => {
          if (this._seeking) {
            this._seeking = false;
            this._updateProgress();
          }
        }, 0);
      });
    }
    this._els.volume.addEventListener('input', () => {
      this._volumeDragging = true;
      const pct = num(this._els.volume.value, 0);
      this._els.volume.style.setProperty('--pct', `${pct}%`);
    });
    this._els.volume.addEventListener('change', () => {
      const pct = clamp(num(this._els.volume.value, 50), 0, 100);
      this._volumeDragging = false;
      this._volumeCache.set(this._selected, pct);
      this._callEntityService('media_player', 'volume_set', { volume_level: pct / 100 });
    });
  }

  _applyConfig() {
    const cfg = this._config;
    const els = this._els;
    els.wrap.style.setProperty('--mac-height', `${cfg.height}px`);
    els.wrap.classList.toggle('no-up-next', !cfg.show_up_next);
    els.sidebar.classList.toggle('hidden', !cfg.show_up_next);
    els.browseLabel.textContent = cfg.browse_label || 'Browse';
    els.browse.hidden = !cfg.show_up_next;
    els.wrap.classList.toggle('empty', !cfg.players.length);
    this._renderTabs();
    this._renderUpNext();
    const els2 = this._els;
    els2.bgA.style.transition = 'none';
    els2.bgB.style.transition = 'none';
    els2.bgA.style.background = `linear-gradient(135deg, ${DEFAULT_COLORS[0]}, ${DEFAULT_COLORS[1]}, ${DEFAULT_COLORS[2]})`;
    els2.bgA.style.opacity = '1';
    els2.bgB.style.opacity = '0';
    requestAnimationFrame(() => {
      els2.bgA.style.transition = '';
      els2.bgB.style.transition = '';
    });
    this._bgActive = 'a';
    this._currentBg = DEFAULT_COLORS.slice();
    this._paletteUrl = '';
  }

  _renderAll() {
    if (!this._built || !this._config) return;
    this._updateState();
    this._updatePalette();
  }

  _playerLabel(player) {
    if (player.name) return player.name;
    const state = this._hass?.states?.[player.entity];
    return state?.attributes?.friendly_name || player.entity.split('.')[1] || player.entity;
  }

  _renderTabs() {
    const els = this._els;
    const players = this._config.players;
    const key = players.map((p) => `${p.entity}|${p.name}|${this._playerLabel(p)}`).join('||') + `::${this._selected}`;
    els.tabs.classList.toggle('hidden', players.length <= 1);
    if (key === this._tabsKey) return;
    this._tabsKey = key;
    els.tabs.innerHTML = players.map((p) => `
      <button class="tab${p.entity === this._selected ? ' active' : ''}" type="button" role="tab"
        aria-selected="${p.entity === this._selected}" data-entity="${esc(p.entity)}"
        title="${esc(this._playerLabel(p))}">${esc(this._playerLabel(p))}</button>`).join('');
  }

  _selectPlayer(entity) {
    if (!entity || entity === this._selected) return;
    if (!this._config.players.some((p) => p.entity === entity)) return;
    this._selected = entity;
    this._queue = null;
    this._nextItems = [];
    this._queueError = '';
    this._lastTrackKey = '';
    this._lastPosEntity = '';
    this._queueFetchedAt = 0;
    this._tabsKey = '';
    this._queueSeq++;
    this._paletteUrl = '';
    this._renderTabs();
    this._renderUpNext();
    this._updateState();
    this._updatePalette();
    this._scheduleQueueRefresh(0);
  }

  _stateInfo() {
    const entity = this._selected;
    const st = this._hass?.states?.[entity];
    const a = st?.attributes || {};
    const q = this._queue && this._queueEntity === entity ? this._queue : null;
    const item = q?.current_item || null;
    const mi = item?.media_item || {};
    const title = a.media_title || mi.name || '';
    const artist = a.media_artist || artistsText(mi.artists) || '';
    const album = a.media_album_name || (mi.album?.name || '');
    const art = a.entity_picture || mi.image || mi.album?.image || '';
    const duration = num(a.media_duration, num(item?.duration, 0));
    const playing = st?.state === 'playing';
    const unavailable = !st || st.state === 'unavailable' || st.state === 'unknown';
    const now = Date.now();
    let position = num(a.media_position, num(q?.elapsed_time, 0));
    if (playing) {
      let anchored = false;
      if (a.media_position_updated_at) {
        const updated = new Date(a.media_position_updated_at).getTime();
        if (Number.isFinite(updated)) {
          const delta = (now - updated) / 1000;
          if (delta >= -1 && delta < 86400) {
            position += Math.max(0, delta);
            anchored = true;
          }
        }
      }
      if (!anchored && q && typeof q.elapsed_time === 'number' && this._queueFetchedAt) {
        position = q.elapsed_time + Math.max(0, (now - this._queueFetchedAt) / 1000);
        anchored = true;
      }
      if (!anchored && this._lastPosEntity === entity) {
        position = this._lastPosValue + Math.max(0, (now - this._lastPosAt) / 1000);
      }
    }
    if (!Number.isFinite(position) || position < 0) position = 0;
    if (duration > 0) position = Math.min(position, duration);
    this._lastPosEntity = entity;
    this._lastPosValue = position;
    this._lastPosAt = now;

    const rawVolume = a.volume_level;
    let volumePct = null;
    if (rawVolume !== null && rawVolume !== undefined && rawVolume !== ''
        && Number.isFinite(Number(rawVolume))) {
      volumePct = clamp(Math.round(Number(rawVolume) * 100), 0, 100);
      this._volumeCache.set(entity, volumePct);
    } else if (this._volumeCache.has(entity)) {
      volumePct = this._volumeCache.get(entity);
    }
    return {
      entity, st, a, title, artist, album, art,
      duration: Math.max(0, duration),
      position: Math.max(0, position),
      playing, unavailable,
      volume: volumePct,
      shuffle: a.shuffle === true,
      repeat: ['off', 'one', 'all'].includes(a.repeat) ? a.repeat : 'off',
    };
  }

  _updateState() {
    if (!this._built || !this._config) return;
    const els = this._els;
    const info = this._stateInfo();
    const cfg = this._config;
    const hasPlayer = cfg.players.length > 0;
    els.wrap.classList.toggle('empty', !hasPlayer);
    if (!hasPlayer) return;

    els.title.textContent = info.unavailable ? 'Unavailable'
      : (info.title || 'Nothing playing');
    els.subtitle.textContent = info.unavailable ? this._playerLabel(cfg.players.find((p) => p.entity === info.entity) || { entity: info.entity })
      : [info.artist, info.album].filter(Boolean).join(' · ');
    els.subtitle.hidden = !els.subtitle.textContent;

    if (info.art) {
      if (els.art.getAttribute('src') !== info.art) {
        els.art.classList.remove('loaded');
        els.artWrap.classList.remove('has-art');
        els.art.src = info.art;
      }
    } else {
      els.art.removeAttribute('src');
      els.art.classList.remove('loaded');
      els.artWrap.classList.remove('has-art');
    }

    const disabled = info.unavailable;
    els.pp.disabled = disabled;
    els.ppIcon.setAttribute('icon', info.playing ? 'mdi:pause' : 'mdi:play');
    els.pp.setAttribute('aria-label', info.playing ? 'Pause' : 'Play');
    els.shuffle.disabled = disabled;
    els.shuffle.classList.toggle('on', info.shuffle);
    els.shuffle.setAttribute('aria-pressed', String(info.shuffle));
    els.repeat.disabled = disabled;
    els.repeat.classList.toggle('on', info.repeat !== 'off');
    els.repeat.querySelector('ha-icon').setAttribute('icon', info.repeat === 'one' ? 'mdi:repeat-once' : 'mdi:repeat');
    els.repeat.setAttribute('aria-label', info.repeat === 'off' ? 'Repeat off'
      : info.repeat === 'all' ? 'Repeat all' : 'Repeat one');
    for (const btn of els.controls.querySelectorAll('button[data-act]')) {
      if (btn.dataset.act !== 'shuffle' && btn.dataset.act !== 'repeat' && btn !== els.pp) {
        btn.disabled = disabled;
      }
    }

    const showVolume = cfg.show_volume;
    els.volumeRow.classList.toggle('hidden', !showVolume);
    if (showVolume) {
      const pct = clamp(info.volume ?? 0, 0, 100);
      if (!this._volumeDragging) {
        els.volume.value = String(pct);
        els.volume.style.setProperty('--pct', `${pct}%`);
      }
      els.volume.disabled = disabled;
      for (const btn of els.volumeRow.querySelectorAll('button')) btn.disabled = disabled;
    }

    els.progressRow.classList.toggle('hidden', !(info.duration > 0));
    if (info.duration > 0) {
      els.seek.disabled = disabled;
      this._updateProgress(info);
    }
    els.error.hidden = !this._error;
    els.error.textContent = this._error;
  }

  _updateProgress(infoOpt) {
    if (!this._built || !this._config) return;
    const cfg = this._config;
    if (!cfg.players.length) return;
    const info = infoOpt || this._stateInfo();
    const els = this._els;
    const duration = info.duration;
    els.progressRow.classList.toggle('hidden', !(duration > 0));
    if (!(duration > 0)) return;
    els.seek.max = String(Math.max(1, Math.round(duration)));
    if (!this._seeking) {
      const pos = clamp(info.position, 0, duration);
      els.seek.value = String(Math.round(pos * 10) / 10);
      els.seek.style.setProperty('--pct', `${duration > 0 ? (pos / duration) * 100 : 0}%`);
      els.pos.textContent = formatTime(pos);
    }
    els.dur.textContent = formatTime(duration);
  }

  _trackKey(state) {
    if (!state) return '';
    const a = state.attributes || {};
    return [state.state, a.media_content_id, a.media_title, a.media_artist,
      a.media_album_name, a.media_duration, a.entity_picture].join('|');
  }

  _scheduleQueueRefresh(delay) {
    clearTimeout(this._queueTimer);
    const entity = this._selected;
    if (!entity) return;
    this._queueTimer = setTimeout(() => this._refreshQueue(entity), delay);
  }

  async _refreshQueue(entity) {
    if (!entity || entity !== this._selected || !this._hass?.callWS) return;
    if (!this._hass.services?.music_assistant?.get_queue) return;
    const seq = ++this._queueSeq;
    const cfg = this._config;
    try {
      const res = await this._hass.callWS({
        type: 'call_service',
        domain: 'music_assistant',
        service: 'get_queue',
        service_data: { limit: 50, offset: 0 },
        target: { entity_id: entity },
        return_response: true,
      });
      if (seq !== this._queueSeq || entity !== this._selected) return;
      const response = res?.response;
      let queue = response && typeof response === 'object'
        ? (response[entity] && typeof response[entity] === 'object' ? response[entity] : response)
        : null;
      if (queue && !queue.queue_id && queue[entity] && typeof queue[entity] === 'object') {
        queue = queue[entity];
      }
      if (!queue || typeof queue !== 'object') {
        this._queue = null;
        this._queueEntity = entity;
        this._nextItems = [];
        this._queueError = '';
      } else {
        const currentIndex = Number.isInteger(queue.current_index) ? queue.current_index : -1;
        let items = Array.isArray(queue.queue_items) ? queue.queue_items : [];
        if (currentIndex >= 0 && currentIndex + 1 >= 50 && (queue.items || 0) > currentIndex + 1) {
          try {
            const page = await this._hass.callWS({
              type: 'call_service', domain: 'music_assistant', service: 'get_queue',
              service_data: { limit: cfg.up_next_count, offset: currentIndex + 1 },
              target: { entity_id: entity },
              return_response: true,
            });
            const pr = page?.response;
            const pq = pr && typeof pr === 'object'
              ? (pr[entity] && typeof pr[entity] === 'object' ? pr[entity] : pr) : null;
            if (pq && Array.isArray(pq.queue_items)) items = pq.queue_items;
          } catch (e) { /* keep the first page */ }
        }
        this._queue = { ...queue, queue_items: items };
        this._queueEntity = entity;
        this._queueFetchedAt = Date.now();
        const parsed = this._parseNextItems(queue, items, currentIndex);
        this._nextItems = parsed;
        this._queueError = '';
      }
    } catch (e) {
      if (seq !== this._queueSeq || entity !== this._selected) return;
      this._queue = null;
      this._queueEntity = entity;
      this._nextItems = [];
      this._queueError = '';
    }
    if (seq !== this._queueSeq || entity !== this._selected) return;
    this._renderUpNext();
    this._updateState();
    this._updatePalette();
  }

  _parseNextItems(queue, items, currentIndex) {
    const idx = Number.isInteger(queue?.current_index) ? queue.current_index : currentIndex;
    let start = 0;
    if (idx >= 0) {
      const firstId = queue?.queue_items?.[0]?.queue_item_id;
      // If queue_items start at index 0, skip the current item.
      if (queue?.queue_id && items.length) {
        const currentId = queue.current_item?.queue_item_id;
        const at = currentId ? items.findIndex((it) => it.queue_item_id === currentId) : -1;
        start = at >= 0 ? at + 1 : idx + 1;
        if (start > items.length) start = items.length;
      }
    }
    // Page fetched from offset current_index + 1 has no current item in it.
    if (items.length && !items.some((it) => it.queue_item_id === queue?.current_item?.queue_item_id)) {
      start = 0;
    }
    return items.slice(start, start + this._config.up_next_count).map((item) => {
      const mi = item.media_item || {};
      const name = mi.name || (typeof item.name === 'string' && item.name.includes(' - ')
        ? item.name.split(' - ').slice(1).join(' - ') : item.name) || '';
      const artists = artistsText(mi.artists);
      return {
        queueItemId: item.queue_item_id || '',
        title: name || 'Unknown track',
        artist: artists,
        image: mi.image || mi.album?.image || '',
        uri: mi.uri || '',
        mediaType: mi.media_type || 'music',
      };
    });
  }

  _renderUpNext() {
    if (!this._built || !this._config) return;
    const els = this._els;
    const cfg = this._config;
    els.sidebar.classList.toggle('hidden', !cfg.show_up_next);
    els.nextList.innerHTML = '';
    const items = cfg.show_up_next ? this._nextItems : [];
    els.nextEmpty.hidden = items.length > 0;
    if (!items.length) {
      els.nextEmpty.textContent = cfg.show_up_next ? 'Nothing up next' : '';
      return;
    }
    items.forEach((item, index) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'next-item';
      btn.dataset.index = String(index);
      btn.title = item.title;
      const thumb = item.image
        ? `<img src="${esc(item.image)}" alt="" loading="lazy">`
        : '<ha-icon icon="mdi:music"></ha-icon>';
      btn.innerHTML = `<span class="next-thumb">${thumb}</span>
        <span class="next-meta"><span class="next-title">${esc(item.title)}</span>
        <span class="next-artist"${item.artist ? '' : ' hidden'}>${esc(item.artist || '')}</span></span>`;
      els.nextList.appendChild(btn);
    });
  }

  _handleAction(act) {
    if (!this._selected) return;
    const entity = this._selected;
    switch (act) {
      case 'pp': {
        const info = this._stateInfo();
        this._callEntityService('media_player', 'media_play_pause');
        this._scheduleQueueRefresh(info.playing ? 300 : 800);
        break;
      }
      case 'prev':
        this._callEntityService('media_player', 'media_previous_track');
        this._scheduleQueueRefresh(500);
        break;
      case 'next':
        this._callEntityService('media_player', 'media_next_track');
        this._scheduleQueueRefresh(500);
        break;
      case 'shuffle': {
        const info = this._stateInfo();
        this._callEntityService('media_player', 'shuffle_set', { shuffle: !info.shuffle });
        break;
      }
      case 'repeat': {
        const info = this._stateInfo();
        const next = info.repeat === 'off' ? 'all' : (info.repeat === 'all' ? 'one' : 'off');
        this._callEntityService('media_player', 'repeat_set', { repeat: next });
        break;
      }
      case 'vol-down':
      case 'vol-up': {
        const info = this._stateInfo();
        const step = this._config.volume_step;
        const pct = clamp((info.volume ?? 0) + (act === 'vol-up' ? step : -step), 0, 100);
        this._volumeCache.set(this._selected, pct);
        this._callEntityService('media_player', 'volume_set', { volume_level: pct / 100 });
        break;
      }
      default: break;
    }
  }

  async _callEntityService(domain, service, data = {}) {
    if (!this._hass || !this._selected) return;
    try {
      await this._hass.callService(domain, service, data, { entity_id: this._selected });
    } catch (e) {
      this._showError(e?.message || `${service} failed`);
    }
  }

  async _playNextItem(index) {
    const item = this._nextItems[index];
    if (!item || !this._selected) return;
    const services = this._hass?.services?.music_assistant;
    try {
      if (services?.play_queue_item && item.queueItemId) {
        await this._hass.callService('music_assistant', 'play_queue_item',
          { queue_item_id: item.queueItemId }, { entity_id: this._selected });
      } else if (item.uri) {
        await this._hass.callService('media_player', 'play_media', {
          media_content_id: item.uri,
          media_content_type: item.mediaType || 'music',
          enqueue: 'play',
        }, { entity_id: this._selected });
      }
      this._scheduleQueueRefresh(500);
    } catch (e) {
      this._showError(e?.message || 'Could not play item');
    }
  }

  _showError(message) {
    this._error = String(message || '');
    clearTimeout(this._errorTimer);
    if (this._error) {
      this._errorTimer = setTimeout(() => {
        this._error = '';
        this._updateState();
      }, 6000);
    }
    this._updateState();
  }

  async _runBrowseAction() {
    const action = this._config?.browse_action || { action: 'more-info' };
    if (!action || action.action === 'none') return;
    if (action.confirmation) {
      const text = typeof action.confirmation === 'object' && action.confirmation.text
        ? action.confirmation.text : 'Are you sure?';
      if (!window.confirm(text)) return;
    }
    try {
      switch (action.action) {
        case 'more-info': {
          const entityId = action.entity || this._selected;
          if (!entityId) return;
          const ev = new CustomEvent('hass-more-info', {
            detail: { entityId }, bubbles: true, composed: true,
          });
          this.dispatchEvent(ev);
          break;
        }
        case 'toggle': {
          const entityId = action.entity || this._selected;
          if (entityId) await this._hass.callService('homeassistant', 'toggle', {}, { entity_id: entityId });
          break;
        }
        case 'navigate': {
          const path = action.navigation_path;
          if (!path) return;
          const nav = new CustomEvent('hass-navigate', {
            detail: { path, replace: action.navigation_replace },
            bubbles: true, composed: true, cancelable: true,
          });
          this.dispatchEvent(nav);
          if (!nav.defaultPrevented) {
            history.pushState(null, '', path);
            window.dispatchEvent(new CustomEvent('location-changed', { detail: { replace: !!action.navigation_replace } }));
          }
          break;
        }
        case 'url': {
          const raw = String(action.url_path || '').trim();
          if (!raw) return;
          if (!/^(https?:|mailto:|tel:|\/)/i.test(raw)) return;
          window.open(raw, '_blank', 'noopener');
          break;
        }
        case 'perform-action':
        case 'call-service': {
          const full = action.perform_action || action.service || '';
          const dot = full.indexOf('.');
          if (dot <= 0) return;
          const domain = full.slice(0, dot);
          const service = full.slice(dot + 1);
          const data = action.data || action.service_data || {};
          await this._hass.callService(domain, service, data, action.target);
          break;
        }
        default: break;
      }
    } catch (e) {
      this._showError(e?.message || 'Action failed');
    }
  }

  _applyBackground(colors, immediate = false) {
    const els = this._els;
    if (!this._currentBg || colors.join('|') === this._currentBg.join('|')) return;
    this._currentBg = colors.slice();
    const nextName = this._bgActive === 'a' ? 'b' : 'a';
    const next = nextName === 'a' ? els.bgA : els.bgB;
    const old = nextName === 'a' ? els.bgB : els.bgA;
    next.style.background = `linear-gradient(135deg, ${colors[0]}, ${colors[1]}, ${colors[2]})`;
    if (immediate) {
      next.style.transition = 'none';
      next.style.opacity = '1';
      old.style.transition = 'none';
      old.style.opacity = '0';
      requestAnimationFrame(() => {
        next.style.transition = '';
        old.style.transition = '';
      });
    } else {
      next.style.opacity = '1';
      old.style.opacity = '0';
    }
    this._bgActive = nextName;
  }

  _updatePalette() {
    if (!this._config) return;
    if (!this._config.use_artwork_colors) {
      this._applyBackground(DEFAULT_COLORS);
      return;
    }
    const info = this._stateInfo();
    const url = info.art || '';
    if (!url) {
      this._paletteUrl = '';
      this._applyBackground(DEFAULT_COLORS);
      return;
    }
    if (url === this._paletteUrl) return;
    this._paletteUrl = url;
    if (this._paletteCache.has(url)) {
      this._applyBackground(this._paletteCache.get(url) || DEFAULT_COLORS);
      return;
    }
    const gen = ++this._paletteGen;
    this._loadPalette(url).then((colors) => {
      if (gen !== this._paletteGen || this._selected !== info.entity) return;
      if (this._stateInfo().art !== url) return;
      this._applyBackground(colors || DEFAULT_COLORS);
    });
  }

  _loadPalette(url) {
    if (this._paletteCache.has(url)) return Promise.resolve(this._paletteCache.get(url));
    if (this._palettePending.has(url)) return this._palettePending.get(url);
    const promise = new Promise((resolve) => {
      const img = new Image();
      let done = false;
      const finish = (result) => {
        if (done) return;
        done = true;
        this._paletteCache.set(url, result || null);
        this._palettePending.delete(url);
        resolve(result);
      };
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = 32; canvas.height = 32;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          ctx.drawImage(img, 0, 0, 32, 32);
          const data = ctx.getImageData(0, 0, 32, 32).data;
          const pixels = [];
          for (let i = 0; i < data.length; i += 4) {
            if (data[i + 3] < 160) continue;
            pixels.push([data[i], data[i + 1], data[i + 2]]);
          }
          finish(paletteFromPixels(pixels));
        } catch (e) {
          finish(null);
        }
      };
      img.onerror = () => finish(null);
      try {
        const absolute = new URL(url, window.location.href);
        if (absolute.origin !== window.location.origin) img.crossOrigin = 'anonymous';
      } catch (e) { /* keep as-is */ }
      img.src = url;
    });
    this._palettePending.set(url, promise);
    return promise;
  }
}

const PLAYER_LABELS = {
  height: 'Card height',
  default_player: 'Default player (optional)',
  show_volume: 'Show volume',
  volume_step: 'Volume button step',
  show_up_next: 'Show Up next',
  up_next_count: 'Up next items',
  use_artwork_colors: 'Tint background from album art',
  browse_label: 'Browse button label',
  browse_action: 'Browse button action',
  entity: 'Player',
  name: 'Label (optional)',
};

const EDITOR_STYLE = `
:host { display: block; }
.editor { display: flex; flex-direction: column; gap: 12px; }
.section-label {
  font-size: 13px;
  font-weight: 600;
  color: var(--primary-text-color);
  margin: 4px 0 2px;
}
.players { display: flex; flex-direction: column; gap: 8px; }
.player-row {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 8px;
  border-radius: 10px;
  background: var(--secondary-background-color, rgba(127,127,127,.08));
}
.player-row ha-form { display: block; }
.row-actions { display: flex; gap: 6px; justify-content: flex-end; }
.row-actions button, .add-btn {
  border: 1px solid var(--divider-color, rgba(127,127,127,.35));
  border-radius: 8px;
  background: transparent;
  color: var(--primary-text-color);
  font: inherit;
  font-size: 12px;
  padding: 4px 10px;
  cursor: pointer;
}
.row-actions button:hover, .add-btn:hover { background: var(--secondary-background-color, rgba(127,127,127,.12)); }
.add-btn { align-self: flex-start; }
.hint {
  font-size: 12px;
  line-height: 1.4;
  color: var(--secondary-text-color);
}
.center { text-align: center; margin-top: 4px; }
`;

class MusicAssistantCardEditor extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._config = {};
    this._hass = null;
    this._built = false;
    this._lastFired = '';
    this._forms = [];
  }

  set hass(hass) {
    this._hass = hass;
    for (const form of this._forms) form.hass = hass;
  }

  setConfig(config) {
    const next = JSON.parse(JSON.stringify(config || {}));
    const raw = JSON.stringify(next);
    if (this._lastFired && raw === this._lastFired) return;
    this._config = next;
    if (!this._built) this._build();
    else this._sync();
  }

  _normalizedConfig() {
    return JSON.parse(JSON.stringify(this._config || {}));
  }

  _normalizePlayers() {
    const list = Array.isArray(this._config.players) ? this._config.players : [];
    return list.map((p) => {
      if (typeof p === 'string') return { entity: p, name: '' };
      return { entity: typeof p?.entity === 'string' ? p.entity : '', name: typeof p?.name === 'string' ? p.name : '' };
    });
  }

  _fire(next) {
    this._config = next;
    this._lastFired = JSON.stringify(next);
    this.dispatchEvent(new CustomEvent('config-changed', {
      detail: { config: next }, bubbles: true, composed: true,
    }));
  }

  _build() {
    this.shadowRoot.innerHTML = `<style>${EDITOR_STYLE}</style>
      <div class="editor">
        <div class="section-label">Players</div>
        <div class="players"></div>
        <button class="add-btn" type="button">+ Add player</button>
        <div class="hint">Pick the Home Assistant media_player entities to show as tabs. The card is blank until at least one player is added.</div>
        <div class="settings"></div>
        <div class="hint">The Browse button action defaults to opening the selected player's more-info dialog when no action is chosen.</div>
        <div class="hint center">Music Assistant Card v${CARD_VERSION}</div>
      </div>`;
    const root = this.shadowRoot;
    this._playersEl = root.querySelector('.players');
    this._settingsEl = root.querySelector('.settings');
    this._forms = [];
    const addBtn = root.querySelector('.add-btn');
    addBtn.addEventListener('click', () => {
      const players = this._normalizePlayers();
      players.push({ entity: '', name: '' });
      const next = this._normalizedConfig();
      next.players = players;
      this._config = next;
      this._renderPlayers();
      this._fire(next);
    });
    this._buildSettingsForm();
    this._renderPlayers();
    this._built = true;
    this._lastFired = JSON.stringify(this._config);
  }

  _buildSettingsForm() {
    const form = document.createElement('ha-form');
    form.hass = this._hass;
    form.schema = [
      {
        name: '',
        type: 'grid',
        schema: [
          { name: 'height', selector: { number: { min: 300, max: 1200, step: 10, mode: 'box', unit_of_measurement: 'px' } } },
          { name: 'default_player', selector: { entity: { domain: 'media_player' } } },
        ],
      },
      { name: 'show_volume', selector: { boolean: {} } },
      { name: 'volume_step', selector: { number: { min: 1, max: 25, step: 1, mode: 'slider', unit_of_measurement: '%' } } },
      { name: 'show_up_next', selector: { boolean: {} } },
      { name: 'up_next_count', selector: { number: { min: 1, max: 10, step: 1, mode: 'slider' } } },
      { name: 'use_artwork_colors', selector: { boolean: {} } },
      { name: 'browse_label', selector: { text: {} } },
      {
        name: 'browse_action',
        selector: {
          ui_action: {
            actions: ['more-info', 'toggle', 'navigate', 'url', 'perform-action', 'none'],
            default_action: 'more-info',
          },
        },
      },
    ];
    form.computeLabel = (schema) => PLAYER_LABELS[schema.name] || schema.name;
    form.data = this._settingsData();
    form.addEventListener('value-changed', (ev) => {
      ev.stopPropagation();
      const value = ev.detail.value || {};
      const next = this._normalizedConfig();
      next.height = clamp(num(value.height, 480), 300, 1200);
      if (value.default_player) next.default_player = value.default_player; else delete next.default_player;
      next.show_volume = value.show_volume !== false;
      next.volume_step = clamp(num(value.volume_step, 5), 1, 25);
      next.show_up_next = value.show_up_next !== false;
      next.up_next_count = clamp(Math.round(num(value.up_next_count, 4)), 1, 10);
      next.use_artwork_colors = value.use_artwork_colors !== false;
      next.browse_label = value.browse_label == null ? 'Browse' : String(value.browse_label);
      if (value.browse_action && value.browse_action.action) next.browse_action = value.browse_action;
      else delete next.browse_action;
      this._fire(next);
    });
    this._settingsEl.appendChild(form);
    this._settingsForm = form;
    this._forms.push(form);
  }

  _settingsData() {
    const c = this._config || {};
    return {
      height: c.height == null ? 480 : c.height,
      default_player: c.default_player || '',
      show_volume: c.show_volume !== false,
      volume_step: c.volume_step == null ? 5 : c.volume_step,
      show_up_next: c.show_up_next !== false,
      up_next_count: c.up_next_count == null ? 4 : c.up_next_count,
      use_artwork_colors: c.use_artwork_colors !== false,
      browse_label: c.browse_label == null ? 'Browse' : c.browse_label,
      browse_action: c.browse_action || undefined,
    };
  }

  _sync() {
    if (this._settingsForm) {
      this._settingsForm.data = this._settingsData();
    }
    this._renderPlayers();
  }

  _renderPlayers() {
    const root = this.shadowRoot;
    this._playersEl.innerHTML = '';
    const players = this._normalizePlayers();
    // Remove stale row forms from hass updates.
    this._forms = this._settingsForm ? [this._settingsForm] : [];
    players.forEach((player, index) => {
      const row = document.createElement('div');
      row.className = 'player-row';
      const form = document.createElement('ha-form');
      form.hass = this._hass;
      form.schema = [
        { name: 'entity', required: true, selector: { entity: { domain: 'media_player' } } },
        { name: 'name', selector: { text: {} } },
      ];
      form.computeLabel = (schema) => PLAYER_LABELS[schema.name] || schema.name;
      form.data = { entity: player.entity || '', name: player.name || '' };
      form.addEventListener('value-changed', (ev) => {
        ev.stopPropagation();
        const value = ev.detail.value || {};
        const next = this._normalizedConfig();
        const list = this._normalizePlayers();
        list[index] = {
          entity: typeof value.entity === 'string' ? value.entity.trim() : '',
          name: typeof value.name === 'string' ? value.name : '',
        };
        next.players = list.map((p) => {
          const rowOut = { entity: p.entity };
          if (p.name) rowOut.name = p.name;
          return rowOut;
        });
        this._fire(next);
      });
      row.appendChild(form);
      const actions = document.createElement('div');
      actions.className = 'row-actions';
      const mk = (label, title, disabled, handler) => {
        const b = document.createElement('button');
        b.type = 'button'; b.textContent = label; b.title = title;
        b.disabled = !!disabled;
        b.addEventListener('click', handler);
        return b;
      };
      const move = (delta) => {
        const list = this._normalizePlayers();
        const j = index + delta;
        if (j < 0 || j >= list.length) return;
        [list[index], list[j]] = [list[j], list[index]];
        const next = this._normalizedConfig();
        next.players = list.map((p) => {
          const rowOut = { entity: p.entity };
          if (p.name) rowOut.name = p.name;
          return rowOut;
        });
        this._fire(next);
        this._renderPlayers();
      };
      actions.appendChild(mk('Up', 'Move player up', index === 0, () => move(-1)));
      actions.appendChild(mk('Down', 'Move player down', index === players.length - 1, () => move(1)));
      actions.appendChild(mk('Remove', 'Remove player', false, () => {
        const list = this._normalizePlayers();
        list.splice(index, 1);
        const next = this._normalizedConfig();
        next.players = list.map((p) => {
          const rowOut = { entity: p.entity };
          if (p.name) rowOut.name = p.name;
          return rowOut;
        });
        this._fire(next);
        this._renderPlayers();
      }));
      row.appendChild(actions);
      this._playersEl.appendChild(row);
      this._forms.push(form);
    });
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('music-assistant-card')) {
  customElements.define('music-assistant-card', MusicAssistantCard);
}
if (typeof customElements !== 'undefined' && !customElements.get('music-assistant-card-editor')) {
  customElements.define('music-assistant-card-editor', MusicAssistantCardEditor);
}

if (typeof window !== 'undefined') {
  window.customCards = window.customCards || [];
  if (!window.customCards.some((c) => c.type === 'music-assistant-card')) {
    window.customCards.push({
      type: 'music-assistant-card',
      name: 'Music Assistant Card',
      description: 'Player tabs, artwork, seek, controls, volume, Up next and a programmable Browse button.',
      preview: false,
    });
  }
}
