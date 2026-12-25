import { openSource } from './source.js';
import { loadImg, natural } from './import.js';
import { getFile, saveBook, settings, set } from './store.js';

const $ = id => document.getElementById(id);
const stage = $('stage'), scroller = $('scroller'), root = $('reader');
let book, src, books, onClose, spreads = [], cur = 0, slots = {}, view = { z: 1, x: 0, y: 0 }, token = 0, io, lock, saveT, noteT, drawnMode;
const cache = new Map(), crops = new Map();
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const RM = matchMedia('(prefers-reduced-motion: reduce)');

export const isOpen = () => !!book;
const dir = () => book.dir || settings.dir;
const wide = i => book.sizes[i][0] > book.sizes[i][1];
const vw = () => root.clientWidth, vh = () => root.clientHeight;
const doubled = () => book.mode === 'double' || (book.mode === 'auto' && vw() > vh());

function url(i) {
  if (cache.has(i)) { const v = cache.get(i); cache.delete(i); cache.set(i, v); return v; }
  const s = src, v = s.page(i).then(b => URL.createObjectURL(b));
  v.catch(() => {});
  cache.set(i, v);
  for (const [k, old] of cache) {
    if (cache.size <= 12) break;
    if (Math.abs(k - page()) > 5) { cache.delete(k); old.then(URL.revokeObjectURL, () => {}); }
  }
  return v;
}
const FULL = [0, 0, 1, 1];
/** Find the printed area by trimming edges that match the corner colour. Capped so art is never cut heavily. */
async function cropOf(i) {
  if (crops.has(i)) return crops.get(i);
  let r = FULL;
  try {
    const im = await loadImg(await (await fetch(await url(i))).blob());
    const w = 160, h = Math.round(160 * im.naturalHeight / im.naturalWidth), c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data, k = d[0] + d[1] + d[2];
    if (k > 660 || k < 90) {
      const off = (x, y) => { const p = (y * w + x) * 4; return Math.abs(d[p] + d[p + 1] + d[p + 2] - k) > 75; };
      const row = y => { let n = 0; for (let x = 0; x < w; x++) n += off(x, y); return n > 2; };
      const col = x => { let n = 0; for (let y = 0; y < h; y++) n += off(x, y); return n > 2; };
      let t = 0, b = h - 1, l = 0, e = w - 1; const my = h * .15, mx = w * .15;
      while (t < my && !row(t)) t++; while (h - 1 - b < my && !row(b)) b--;
      while (l < mx && !col(l)) l++; while (w - 1 - e < mx && !col(e)) e--;
      l = Math.max(0, l - 1); t = Math.max(0, t - 1); e = Math.min(w, e + 2); b = Math.min(h, b + 2);
      r = [l / w, t / h, (e - l) / w, (b - t) / h];
    }
  } catch {}
  crops.set(i, r);
  return r;
}

function plan() {
  const rtl = dir() === 'rtl', out = [], n = book.count;
  if (doubled()) {
    for (let i = 0; i < n;) {
      if ((i === 0 && book.offset) || wide(i) || i + 1 >= n || wide(i + 1)) out.push([{ p: i++, r: FULL }]);
      else { out.push([{ p: i, r: FULL }, { p: i + 1, r: FULL }]); i += 2; }
    }
  } else for (let i = 0; i < n; i++) {
    if (wide(i) && settings.split && vw() < vh()) {
      const L = { p: i, r: [0, 0, .5, 1], half: 1 }, R = { p: i, r: [.5, 0, .5, 1], half: 1 };
      out.push([rtl ? R : L], [rtl ? L : R]);
    } else out.push([{ p: i, r: FULL }]);
  }
  return out;
}
const page = () => !book ? 0 : book.mode === 'scroll' ? book.at : spreads[cur]?.[0].p ?? 0;

async function fill(slot, spread, k) {
  slot.replaceChildren();
  const inner = document.createElement('div');
  inner.className = 'spread'; slot.append(inner); slot.inner = inner;
  const units = spread.map(u => ({ ...u }));
  const lay = () => {
    const asp = units.map(u => book.sizes[u.p][0] * u.r[2] / (book.sizes[u.p][1] * u.r[3])), sum = asp.reduce((a, b) => a + b);
    const h = settings.fit === 'width' ? vw() / sum : Math.min(vh(), vw() / sum);
    slot.w = h * sum; slot.h = h;
    inner.style.width = slot.w + 'px'; inner.style.height = h + 'px';
    units.forEach((u, i) => {
      if (!u.el) return;
      const w = h * asp[i], [x, y, rw, rh] = u.r;
      u.el.style.cssText = `width:${w}px;height:${h}px`;
      u.im.style.cssText = `width:${w / rw}px;height:${h / rh}px;left:${-x * w / rw}px;top:${-y * h / rh}px`;
    });
    if (slots[cur] === slot) place();
    else place(slot, { z: 1, x: 0, y: 0 });
  };
  for (const u of units) {
    u.el = document.createElement('div'); u.im = new Image(); u.im.alt = `第 ${u.p + 1} 页`; u.im.draggable = false;
    u.el.className = 'pg wait'; u.el.append(u.im);
  }
  inner.append(...(dir() === 'rtl' ? [...units].reverse() : units).map(u => u.el));
  lay();
  await Promise.all(units.map(async u => {
    try {
      const src = await url(u.p);
      if (settings.crop && !u.half && !wide(u.p)) { u.r = await cropOf(u.p); lay(); }
      u.im.src = src; await u.im.decode();
      u.el.classList.remove('wait');
    } catch { if (slots[k] === slot) { u.el.classList.remove('wait'); u.el.classList.add('bad'); } }
  }));
}

function limits(slot = slots[cur], z = view.z) {
  return { x: Math.max(0, (slot.w * z - vw()) / 2), y: Math.max(0, (slot.h * z - vh()) / 2) };
}
function place(slot = slots[cur], v = view) {
  if (!slot) return;
  const l = limits(slot, v.z);
  if (v === view) { v.x = clamp(v.x, -l.x, l.x); v.y = clamp(v.y, -l.y, l.y); } else v.y = l.y;
  slot.inner.style.transform = `translate(${v.x}px,${v.y}px) scale(${v.z})`;
}
const side = k => (k - cur) * (dir() === 'rtl' ? -1 : 1);
function shift(dx = 0, anim = false) {
  for (const k in slots) {
    const s = slots[k];
    s.style.transition = anim && settings.anim && !RM.matches ? 'transform .22s ease-out' : 'none';
    s.style.transform = `translateX(${side(+k) * (vw() + 12) + dx}px)`;
  }
}
function show(k, anim) {
  const from = cur;
  cur = clamp(k, 0, spreads.length - 1);
  if (from !== cur) view = { z: 1, x: 0, y: 0 };
  if (Math.abs(from - cur) > 1) anim = false;
  for (const q of [cur, cur + 1, cur - 1]) if (spreads[q] && !slots[q]) {
    const s = slots[q] = document.createElement('div');
    s.className = 'slot'; stage.append(s);
    s.style.transform = `translateX(${(q - from) * (dir() === 'rtl' ? -1 : 1) * (vw() + 12)}px)`;
    fill(s, spreads[q], q);
  }
  if (from !== cur) { view.y = limits().y; place(); }
  if (anim) stage.offsetWidth;
  shift(0, anim);
  const t = ++token;
  setTimeout(() => { if (t === token) for (const q in slots) if (Math.abs(q - cur) > 1) { slots[q].remove(); delete slots[q]; } }, anim ? 260 : 0);
  progress(page());
}
function go(d) { // d = +1 forward in reading order
  if (book.mode === 'scroll') return scroller.scrollBy({ top: d * vh() * .85, behavior: RM.matches ? 'auto' : 'smooth' });
  if (cur + d < 0) { shift(0, true); return note('已经是第一页'); }
  if (cur + d >= spreads.length) { shift(0, true); return finished(); }
  show(cur + d, true);
}

function progress(p) {
  book.at = p;
  const last = book.mode === 'scroll' ? p : Math.max(...(spreads[cur] || [{ p }]).map(u => u.p));
  if (last >= book.count - 1) book.done = true;
  book.read = Date.now();
  $('seek').value = p; $('seek').style.setProperty('--p', (book.count > 1 ? p / (book.count - 1) * 100 : 100) + '%');
  const ch = book.chapters.filter(c => c.at <= last).pop();
  $('where').textContent = (last > p ? `${p + 1}–${last + 1}` : p + 1) + ` / ${book.count}` + (ch ? `　${ch.name}` : '');
  $('mark').setAttribute('aria-pressed', book.marks.includes(p));
  clearTimeout(saveT); saveT = setTimeout(flush, 400);
}
const flush = () => { clearTimeout(saveT); if (book) saveBook(book).catch(() => note('进度没有保存成功，存储空间可能不足')); };

function drawScroll() {
  io?.disconnect(); scroller.replaceChildren();
  const els = book.sizes.map(([w, h], i) => {
    const e = document.createElement('div'); e.className = 'strip wait'; e.dataset.i = i;
    e.style.aspectRatio = `${w}/${h}`; e.style.width = settings.width + '%';
    return e;
  });
  scroller.append(...els);
  io = new IntersectionObserver(list => {
    for (const { target: e, isIntersecting: on } of list) {
      if (!on) { e.replaceChildren(); e.classList.add('wait'); continue; }
      if (e.firstChild) continue;
      const im = new Image(); im.alt = `第 ${+e.dataset.i + 1} 页`; e.append(im);
      url(+e.dataset.i).then(u => { im.src = u; return im.decode(); }).then(() => e.classList.remove('wait'), () => { if (im.isConnected) e.classList.add('bad'); });
    }
  }, { root: scroller, rootMargin: '150% 0px' });
  els.forEach(e => io.observe(e));
  jump(book.at);
}
let scT;
scroller.addEventListener('scroll', () => {
  if (scT) return;
  scT = setTimeout(() => {
    scT = 0;
    if (!book || book.mode !== 'scroll') return;
    const y = scroller.scrollTop + vh() * .4, k = scroller.children;
    let a = 0, b = k.length - 1;
    while (a < b) { const m = (a + b + 1) >> 1; if (k[m].offsetTop <= y) a = m; else b = m - 1; }
    if (scroller.scrollTop + vh() >= scroller.scrollHeight - 4) a = k.length - 1;
    progress(a);
  }, 120);
}, { passive: true });

function jump(p) {
  if (book.mode === 'scroll') { const e = scroller.children[p]; if (e) scroller.scrollTop = e.offsetTop; return progress(p); }
  const k = spreads.findIndex(s => s.some(u => u.p === p));
  show(k < 0 ? 0 : k, false);
}

function draw() {
  if (!book) return;
  const p = clamp(book.at, 0, book.count - 1), sc = book.mode === 'scroll';
  token++; slots = {}; stage.replaceChildren(); view = { z: 1, x: 0, y: 0 };
  stage.hidden = sc; scroller.hidden = !sc; drawnMode = book.mode;
  root.dataset.bg = settings.bg;
  $('dim').style.opacity = settings.dim / 100; $('warm').style.opacity = settings.warm / 100;
  $('seek').style.direction = !sc && dir() === 'rtl' ? 'rtl' : 'ltr';
  $('seek').classList.toggle('rtl', !sc && dir() === 'rtl');
  if (sc) { spreads = []; drawScroll(); }
  else { io?.disconnect(); scroller.replaceChildren(); spreads = plan(); cur = 0; jump(p); view.y = limits().y; place(); }
  panel();
}

// ---- gestures (paged mode) ----
const pts = new Map(); let g = null, tapT = 0, tapAt = 0;
stage.addEventListener('pointerdown', e => {
  if (e.button) return;
  try { stage.setPointerCapture(e.pointerId); } catch {}
  pts.set(e.pointerId, [e.clientX, e.clientY]);
  if (pts.size === 1) g = { x: e.clientX, y: e.clientY, t: e.timeStamp, vx: view.x, vy: view.y, axis: null, dx: 0 };
  else if (pts.size === 2 && slots[cur]) {
    const [a, b] = [...pts.values()];
    shift(0, true);
    g = { pinch: Math.hypot(a[0] - b[0], a[1] - b[1]), z: view.z, cx: (a[0] + b[0]) / 2 - vw() / 2, cy: (a[1] + b[1]) / 2 - vh() / 2, vx: view.x, vy: view.y };
  }
});
stage.addEventListener('pointermove', e => {
  if (!pts.has(e.pointerId) || !g || !slots[cur]) return;
  pts.set(e.pointerId, [e.clientX, e.clientY]);
  if (g.pinch) {
    if (pts.size < 2) return;
    const [a, b] = [...pts.values()], z = clamp(g.z * Math.hypot(a[0] - b[0], a[1] - b[1]) / g.pinch, 1, 6);
    const cx = (a[0] + b[0]) / 2 - vw() / 2, cy = (a[1] + b[1]) / 2 - vh() / 2;
    view.z = z; view.x = cx - (g.cx - g.vx) * z / g.z; view.y = cy - (g.cy - g.vy) * z / g.z;
    return place();
  }
  const dx = e.clientX - g.x, dy = e.clientY - g.y, l = limits();
  if (!g.axis) {
    if (Math.hypot(dx, dy) < 8) return;
    const horiz = Math.abs(dx) > Math.abs(dy);
    const edge = l.x < 1 || (dx > 0 ? g.vx >= l.x - 1 : g.vx <= -l.x + 1);
    g.axis = horiz && edge ? 'flip' : 'pan';
  }
  if (g.axis === 'flip') { g.dx = dx; shift(dx); } else { view.x = g.vx + dx; view.y = g.vy + dy; place(); }
});
const up = e => {
  if (!pts.delete(e.pointerId) || !g) return;
  if (pts.size) return; // wait until every finger has lifted
  const s = g; g = null;
  if (s.pinch) { if (view.z < 1.05) { view.z = 1; place(); } return; }
  if (e.type === 'pointercancel') return shift(0, true);
  if (s.axis === 'flip') {
    const fast = Math.abs(s.dx) / Math.max(1, e.timeStamp - s.t) > .35;
    if (Math.abs(s.dx) > vw() * .18 || (fast && Math.abs(s.dx) > 24)) return go((s.dx < 0) === (dir() === 'ltr') ? 1 : -1);
    return shift(0, true);
  }
  if (!s.axis && e.timeStamp - s.t < 500) tap(e.clientX, e.clientY, e.timeStamp);
};
stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);
for (const n of ['gesturestart', 'gesturechange']) root.addEventListener(n, e => e.preventDefault());
root.addEventListener('contextmenu', e => e.preventDefault());

function tap(x, y, t) {
  if (!$('panel').hidden) { $('panel').hidden = true; return; }
  const f = x / vw();
  if (f < .28 || f > .72) return go((f > .72) === (dir() === 'ltr') ? 1 : -1);
  if (t - tapAt < 280) { // double tap in the middle: zoom at that point
    clearTimeout(tapT); tapAt = 0;
    if (view.z > 1.05) { view.z = 1; view.x = 0; view.y = limits().y; }
    else { const k = 2.2, cx = x - vw() / 2, cy = y - vh() / 2; view.z = k; view.x = cx - (cx - view.x) * k; view.y = cy - (cy - view.y) * k; }
    return place();
  }
  tapAt = t; tapT = setTimeout(() => bars(), 285);
}
scroller.addEventListener('click', () => { if (!$('panel').hidden) $('panel').hidden = true; else bars(); });
stage.addEventListener('wheel', e => { e.preventDefault(); if (e.ctrlKey) { view.z = clamp(view.z * Math.exp(-e.deltaY / 200), 1, 6); } else view.y -= e.deltaY; place(); }, { passive: false });

const bars = on => { root.classList.toggle('bare', on === undefined ? undefined : !on); if (root.classList.contains('bare')) $('panel').hidden = true; };
function note(s) { const n = $('note'); n.textContent = s; n.hidden = false; clearTimeout(noteT); noteT = setTimeout(() => n.hidden = true, 1800); }

const nextBook = () => {
  const l = books().filter(b => b.series === book.series).sort((a, b) => natural(a.title, b.title));
  return l[l.findIndex(b => b.id === book.id) + 1];
};
function finished() {
  const n = nextBook();
  $('endname').textContent = n ? `下一本：${n.title}` : '这一套已经没有下一本了。';
  $('endnext').hidden = !n; $('end').showModal();
}
$('endnext').onclick = () => { const n = nextBook(); $('end').close(); switchTo(n); };
$('endback').onclick = () => { $('end').close(); close(); };
async function switchTo(b) { const cb = onClose, l = books; await close(true); if (b.done) { b.at = 0; b.done = false; } open(b, l, cb); }

// ---- panel ----
function panel() {
  for (const el of $('panel').querySelectorAll('[data-k]')) {
    const k = el.dataset.k, v = k === 'mode' || k === 'offset' ? book[k] : k === 'dir' ? dir() : settings[k];
    if (el.type === 'checkbox') el.checked = v;
    else if (el.type === 'range') { el.value = v; el.style.setProperty('--p', (v - el.min) / (el.max - el.min) * 100 + '%'); }
    else for (const b of el.children) b.setAttribute('aria-pressed', b.value === String(v));
  }
  const sc = book.mode === 'scroll';
  for (const e of $('panel').querySelectorAll('[data-for]')) e.hidden = (e.dataset.for === 'scroll') !== sc;
}
async function change(k, v) {
  if (k === 'mode' || k === 'dir' || k === 'offset') {
    book[k] = v;
    if (k !== 'offset') { // direction and mode belong to the whole series
      if (k === 'dir') set('dir', v);
      for (const b of books()) if (b.series === book.series && b !== book) { b[k] = v; saveBook(b).catch(() => {}); }
    }
    flush();
  } else set(k, v);
  if (k === 'dim' || k === 'warm') { $(k).style.opacity = v / 100; return panel(); }
  if (k === 'width') { for (const e of scroller.children) e.style.width = v + '%'; jump(book.at); return panel(); }
  draw();
}
$('panel').addEventListener('click', e => { const b = e.target.closest('button[value]'); if (b) change(b.parentElement.dataset.k, b.value); });
$('panel').addEventListener('input', e => { const t = e.target; change(t.dataset.k, t.type === 'checkbox' ? t.checked : +t.value); });
$('opts').onclick = () => { $('panel').hidden = !$('panel').hidden; };
$('back').onclick = () => close();
$('seek').oninput = e => jump(+e.target.value);
$('mark').onclick = () => {
  const p = page(), i = book.marks.indexOf(p);
  if (i < 0) book.marks.push(p); else book.marks.splice(i, 1);
  book.marks.sort((a, b) => a - b); $('mark').setAttribute('aria-pressed', i < 0); note(i < 0 ? '已加书签' : '已取消书签'); flush();
};
$('toc').onclick = () => {
  const row = (label, p) => { const b = document.createElement('button'); b.textContent = label; b.append(Object.assign(document.createElement('span'), { textContent: `第 ${p + 1} 页` })); b.onclick = () => { $('tocbox').close(); jump(p); }; return b; };
  const none = s => Object.assign(document.createElement('p'), { textContent: s });
  $('marks').replaceChildren(...(book.marks.length ? book.marks.map((p, i) => row(`书签 ${i + 1}`, p)) : [none('还没有书签。看到想记住的一页，点右上角的书签按钮。')]));
  $('chaps').replaceChildren(...(book.chapters.length ? book.chapters.map(c => row(c.name, c.at)) : [none('这本没有分章节。')]));
  $('tocbox').showModal();
};
addEventListener('keydown', e => {
  if (!book || document.querySelector('dialog[open]') || e.target.matches('input')) return;
  const f = dir() === 'ltr' || book.mode === 'scroll' ? 1 : -1;
  const act = { ArrowRight: () => go(f), ArrowLeft: () => go(-f), ' ': () => go(1), ArrowDown: () => go(1), ArrowUp: () => go(-1), Escape: () => close() }[e.key];
  if (act && !(e.key === ' ' && e.target.matches('button'))) { e.preventDefault(); act(); }
});
let rz, lastSize = '';
const ro = new ResizeObserver(() => { clearTimeout(rz); rz = setTimeout(() => { const s = vw() + 'x' + vh(); if (book && src && s !== lastSize) { lastSize = s; draw(); } }, 80); });
ro.observe(root);

const wake = async () => { try { lock = await navigator.wakeLock?.request('screen'); } catch {} };
document.addEventListener('visibilitychange', () => { if (!book) return; if (document.hidden) flush(); else wake(); });
addEventListener('pagehide', flush);

export async function open(b, list, closed) {
  book = b; books = list; onClose = closed; src = null;
  root.hidden = false; document.body.classList.add('reading');
  root.dataset.bg = settings.bg; bars(true); $('panel').hidden = true;
  stage.replaceChildren(); scroller.replaceChildren(); slots = {};
  $('name').textContent = b.title; $('seek').max = b.count - 1; wake();
  try {
    const file = await getFile(b.id);
    if (!file) throw Error('找不到漫画文件，可能被系统清理了，请重新导入');
    const s = await openSource(b, file);
    if (book !== b) return s.close();
    src = s;
  } catch (e) { note(e.message); setTimeout(() => { if (book === b) close(); }, 1900); return; }
  lastSize = vw() + 'x' + vh();
  draw();
  setTimeout(() => { if (book === b && $('panel').hidden) bars(false); }, 2200);
}
export async function close(silent) {
  if (!book) return;
  flush(); io?.disconnect(); src?.close();
  for (const v of cache.values()) v.then(URL.revokeObjectURL, () => {});
  cache.clear(); crops.clear(); slots = {}; stage.replaceChildren(); scroller.replaceChildren();
  book = src = null; lock?.release().catch(() => {}); lock = null;
  root.hidden = true; document.body.classList.remove('reading');
  if (silent !== true) onClose?.();
}
