import { readZip, readEntry, makeZip } from './zip.js';
import { IMG, mime, openPdf, renderPdf } from './source.js';
import { addBook, saveBook } from './store.js';

const BOOK = /\.(cbz|zip|cbr|rar|pdf|epub)$/i;
const cmp = new Intl.Collator('zh', { numeric: true }).compare;
export const natural = (a, b) => cmp(a, b);
const junk = n => /(^|\/)(\.|__MACOSX)/.test(n);
const byPath = (a, b) => { // compare folder by folder, so chapters stay together
  a = a.split('/'); b = b.split('/');
  for (let i = 0; i < Math.min(a.length, b.length); i++) { const c = cmp(a[i], b[i]); if (c) return c; }
  return a.length - b.length;
};
const base = n => n.split('/').pop().replace(/\.[^.]+$/, '');

export function seriesOf(title) {
  const s = title.replace(/[\[【(（][^\]】)）]*[\]】)）]/g, ' ')
    .replace(/[\s_\-·.]*(第\s*[\d零一二三四五六七八九十百]+\s*[卷册冊话話集部回]|(vol|v|ch|c|ep|#)\.?\s*\d+(\.\d+)?|\d+(\.\d+)?\s*[卷册冊话話集回]?)\s*(完|end)?\s*$/i, '')
    .replace(/[\s_\-·.]+$/, '').trim();
  return s || title;
}

function headerSize(ab) {
  const d = new DataView(ab), n = ab.byteLength;
  if (n < 30) return;
  if (d.getUint32(0) === 0x89504e47) return [d.getUint32(16), d.getUint32(20)];
  if (d.getUint32(0) === 0x47494638) return [d.getUint16(6, true), d.getUint16(8, true)];
  if (d.getUint16(0) === 0xffd8) {
    for (let i = 2; i + 9 < n;) {
      if (d.getUint8(i) !== 0xff) { i++; continue; }
      const m = d.getUint8(i + 1);
      if (m === 0xff) { i++; continue; }
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return [d.getUint16(i + 7), d.getUint16(i + 5)];
      i += 2 + d.getUint16(i + 2);
    }
    return;
  }
  if (d.getUint32(0) === 0x52494646 && d.getUint32(8) === 0x57454250) {
    const t = d.getUint32(12), u24 = o => d.getUint16(o, true) | d.getUint8(o + 2) << 16;
    if (t === 0x56503858) return [u24(24) + 1, u24(27) + 1];
    if (t === 0x56503820) return [d.getUint16(26, true) & 0x3fff, d.getUint16(28, true) & 0x3fff];
    if (t === 0x5650384c) { const b = d.getUint32(21, true); return [(b & 0x3fff) + 1, (b >> 14 & 0x3fff) + 1]; }
  }
}
export async function loadImg(blob) {
  const im = new Image(), u = URL.createObjectURL(blob);
  try { im.src = u; await im.decode(); return im; } finally { setTimeout(() => URL.revokeObjectURL(u), 5000); }
}
async function sizeOf(blob, e) {
  const head = await readEntry(blob, e, 65536);
  let s = headerSize(await head.arrayBuffer());
  if (s) return s;
  try {
    const full = new Blob([await readEntry(blob, e)], { type: mime(e.name) });
    s = headerSize(await full.arrayBuffer());
    if (s) return s;
    const im = await loadImg(full);
    return [im.naturalWidth || 700, im.naturalHeight || 1000];
  } catch { return [700, 1000]; }
}
async function thumb(blob) {
  try {
    const im = await loadImg(blob), w = im.naturalWidth, h = im.naturalHeight;
    // A wide first page is usually a full jacket: the front cover is one half; keep the centre crop simple.
    const sw = Math.min(w, h * .75), sh = Math.min(h, w / .62), c = document.createElement('canvas');
    c.width = 480; c.height = Math.round(480 * sh / sw);
    c.getContext('2d').drawImage(im, (w - sw) / 2, 0, sw, sh, 0, 0, c.width, c.height);
    return await new Promise(r => c.toBlob(r, 'image/jpeg', .85));
  } catch { return null; }
}

/** EPUB: follow the reading order in the package file, falling back to file names. */
async function epubOrder(blob, list) {
  try {
    const map = new Map(list.map(e => [e.name, e]));
    const xml = async (n, t = 'application/xml') => new DOMParser().parseFromString(await (await readEntry(blob, map.get(n))).text(), t);
    const rel = (from, to) => decodeURIComponent(new URL(to, 'http://x/' + from).pathname.slice(1));
    const opf = (await xml('META-INF/container.xml')).getElementsByTagNameNS('*', 'rootfile')[0].getAttribute('full-path');
    const doc = await xml(opf), items = {}, out = [];
    for (const i of doc.getElementsByTagNameNS('*', 'item')) items[i.id] = rel(opf, i.getAttribute('href'));
    for (const r of doc.getElementsByTagNameNS('*', 'itemref')) {
      const f = items[r.getAttribute('idref')];
      if (!map.has(f)) continue;
      for (const im of (await xml(f, 'text/html')).querySelectorAll('img,image')) {
        const n = rel(f, im.getAttribute('src') || im.getAttribute('xlink:href') || im.getAttribute('href') || '');
        if (map.has(n) && !out.includes(n)) out.push(n);
      }
    }
    return out;
  } catch { return []; }
}

async function unrar(file, report) {
  const wasm = await (await fetch(new URL('../vendor/unrar.wasm', import.meta.url))).arrayBuffer();
  const data = await file.arrayBuffer(), out = [];
  const w = new Worker(new URL('../vendor/unrar-worker.js', import.meta.url));
  try {
    await new Promise((ok, no) => {
      w.onerror = () => no(Error('RAR 解压组件无法启动'));
      w.onmessage = ({ data: m }) => {
        if (m.error) return no(Error(m.error));
        if (m.done) return ok();
        out.push({ name: m.name, blob: new Blob([m.bytes]) });
        report(`解压 ${m.n}/${m.total}`);
      };
      w.postMessage({ wasm, file: data }, [wasm, data]);
    });
  } finally { w.terminate(); }
  return out;
}

const chapters = pages => {
  const out = []; let last;
  pages.forEach((n, i) => {
    const d = n.split('/').slice(0, -1).join('/');
    if (d !== last) { out.push({ name: d.split('/').pop() || '开头', at: i }); last = d; }
  });
  return out.length > 1 ? out : [];
};

async function finish(title, blob, kind, pages, sizes, cover, extra) {
  const tall = sizes.filter(([w, h]) => h / w > 2.2).length > sizes.length / 2;
  const book = {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
    title, series: seriesOf(title), kind, pages, count: sizes.length, sizes, size: blob.size, cover,
    chapters: kind === 'zip' ? chapters(pages) : [], at: 0, marks: [], added: Date.now(), read: 0, done: false,
    mode: tall ? 'scroll' : 'auto', dir: null, offset: true, ...extra,
  };
  await addBook(book, blob);
  return book;
}

export async function zipBook(title, blob, report = () => {}, epub = false, extra) {
  const list = (await readZip(blob)).filter(e => !junk(e.name) && !e.name.endsWith('/'));
  let pages = epub ? await epubOrder(blob, list) : [];
  if (!pages.length) pages = list.map(e => e.name).filter(n => IMG.test(n)).sort(byPath);
  if (!pages.length) {
    const inner = list.filter(e => BOOK.test(e.name)).sort((a, b) => byPath(a.name, b.name)), books = [];
    for (const e of inner) books.push(...await importFile(new File([await readEntry(blob, e)], e.name.split('/').pop()), report));
    if (books.length) return books;
    throw Error('里面没有找到图片');
  }
  const map = new Map(list.map(e => [e.name, e])), sizes = [];
  if (map.get(pages[0]).locked) throw Error('压缩包有密码，请先解密');
  for (const n of pages) {
    sizes.push(await sizeOf(blob, map.get(n)));
    if (sizes.length % 10 === 0) report(`整理 ${sizes.length}/${pages.length} 页`);
  }
  const cover = await thumb(new Blob([await readEntry(blob, map.get(pages[0]))], { type: mime(pages[0]) }));
  return [await finish(title, blob, 'zip', pages, sizes, cover, extra)];
}

async function importFile(file, report) {
  const title = base(file.name), magic = new Uint8Array(await file.slice(0, 6).arrayBuffer());
  const is = s => [...s].every((c, i) => magic[i] === c.charCodeAt(0));
  // Trust the content rather than the extension: many .cbr files are really ZIPs, and vice versa.
  if (is('PK')) return zipBook(title, new Blob([file]), report, /\.epub$/i.test(file.name));
  if (is('Rar!')) {
    const files = await unrar(file, report);
    if (!files.length) throw Error('里面没有找到图片');
    return zipBook(title, await makeZip(files), report);
  }
  if (is('%PDF')) {
    const blob = new Blob([file]), doc = await openPdf(blob), sizes = [];
    try {
      for (let i = 1; i <= doc.numPages; i++) {
        const v = (await doc.getPage(i)).getViewport({ scale: 1 });
        sizes.push([Math.round(v.width), Math.round(v.height)]);
        if (i % 10 === 0) report(`整理 ${i}/${doc.numPages} 页`);
      }
      return [await finish(title, blob, 'pdf', [], sizes, await thumb(await renderPdf(doc, 0, 900)))];
    } finally { doc.destroy(); }
  }
  if (is('7z')) throw Error('不支持 7z / CB7，请转成 ZIP');
  throw Error('不是支持的漫画格式');
}

/** Import anything the picker or a drop returned. Loose images become one book per top folder. */
export async function importAll(files, existing, report) {
  const have = new Set(existing.map(b => b.src)), added = [], errors = [], loose = new Map(), jobs = [];
  for (const f of files) {
    const path = f.webkitRelativePath || f.name;
    if (junk(path)) continue;
    if (IMG.test(f.name) && !/\.svg$/i.test(f.name)) {
      const k = path.includes('/') ? path.split('/')[0] : '';
      if (!loose.has(k)) loose.set(k, []);
      loose.get(k).push({ name: k ? path.slice(k.length + 1) : f.name, blob: f });
    } else if (BOOK.test(f.name)) jobs.push(f);
    else if (!f.webkitRelativePath) errors.push(`${f.name}：不支持这种文件`);
  }
  jobs.sort((a, b) => natural(a.name, b.name));
  const total = jobs.length + loose.size; let n = 0;
  const run = async (name, src, fn) => {
    n++;
    const say = s => report(`${n}/${total}　${name}${s ? '　' + s : ''}`);
    say('');
    if (have.has(src)) { errors.push(`${name}：书架上已经有了，已跳过`); return; }
    try {
      for (const b of await fn(say)) { b.src = src; await saveBook(b); added.push(b); }
    } catch (e) {
      errors.push(`${name}：${e.name === 'QuotaExceededError' ? '存储空间不足' : e.message || e}`);
    }
  };
  for (const f of jobs) await run(f.name, f.name + '|' + f.size, say => importFile(f, say));
  for (const [k, list] of loose) {
    const d = new Date(), name = k || `图片 ${d.getMonth() + 1}月${d.getDate()}日 ${d.getHours()}:${String(d.getMinutes()).padStart(2, 0)}`;
    const src = 'img|' + k + '|' + list.length + '|' + list.reduce((s, f) => s + f.blob.size, 0);
    // Photos picked together may share a name, which would collide inside the ZIP.
    const seen = new Set();
    for (const f of list) { let i = 1; const o = f.name; while (seen.has(f.name)) f.name = o.replace(/(\.[^.]+)$/, `-${++i}$1`); seen.add(f.name); }
    await run(name, src, async say => zipBook(name, await makeZip(list), say));
  }
  return { added, errors };
}
