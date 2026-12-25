import { allBooks, saveBook, removeBook, settings, set } from './store.js';
import { importAll, natural } from './import.js';
import { addGuide } from './guide.js';
import { open } from './reader.js';

const $ = id => document.getElementById(id);
let books = [], series = null, editing = null;
const urls = new Map();
const coverUrl = b => { if (!b.cover) return ''; if (!urls.has(b.id)) urls.set(b.id, URL.createObjectURL(b.cover)); return urls.get(b.id); };
const el = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids); return e; };
const pct = b => b.done ? 100 : b.read ? Math.max(1, Math.round(b.at / Math.max(1, b.count - 1) * 100)) : 0;
const state = b => b.done ? '读完' : b.read ? `${b.at + 1} / ${b.count}` : `${b.count} 页`;

function picture(b) {
  const f = el('div', 'cover'), u = coverUrl(b);
  if (u) { const i = new Image(); i.src = u; i.alt = ''; i.loading = 'lazy'; f.append(i); } else f.append(el('b', '', b.title));
  return f;
}
function card(b) {
  const main = el('button', 'book', picture(b), el('strong', '', b.title), el('span', 'st', state(b)));
  const bar = el('i', 'bar'); bar.style.setProperty('--p', pct(b) + '%'); main.children[0].append(bar);
  main.onclick = () => read(b);
  const more = el('button', 'more'); more.innerHTML = '<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>';
  more.setAttribute('aria-label', `管理 ${b.title}`); more.onclick = () => edit(b);
  return el('div', 'item', main, more);
}
function stack(name, list) {
  const m = el('button', 'book pile', picture(list[0]), el('strong', '', name), el('span', 'st', `${list.length} 本，读完 ${list.filter(b => b.done).length} 本`));
  m.onclick = () => { series = name; $('find').value = ''; render(); scrollTo(0, 0); };
  return el('div', 'item', m);
}
function render() {
  const q = $('find').value.trim().toLowerCase();
  if (series && !books.some(b => b.series === series)) series = null;
  const last = books.filter(b => b.read && !b.done).sort((a, b) => b.read - a.read)[0] || (books.length === 1 && !books[0].done ? books[0] : null);
  $('hero').hidden = !last || !!series || !!q;
  if (last) {
    $('hcover').replaceChildren(picture(last)); $('htitle').textContent = last.title;
    $('hstate').textContent = last.read ? `看到第 ${last.at + 1} 页，共 ${last.count} 页` : `共 ${last.count} 页，还没开始看`;
    $('hgo').textContent = last.read ? '继续看' : '开始看'; $('hgo').onclick = $('hcover').onclick = () => read(last);
    $('hbar').style.setProperty('--p', pct(last) + '%');
  }
  $('up').hidden = !series; $('drop').hidden = !series; $('title').textContent = series || '书架';
  const groups = new Map(), key = { recent: b => -Math.max(b.read, b.added), added: b => -b.added };
  let items;
  if (series) items = books.filter(b => b.series === series && (!q || b.title.toLowerCase().includes(q))).sort((a, b) => natural(a.title, b.title)).map(card);
  else if (q) items = books.filter(b => (b.title + b.series).toLowerCase().includes(q)).sort((a, b) => natural(a.title, b.title)).map(card);
  else {
    for (const b of books) groups.set(b.series, [...(groups.get(b.series) || []), b]);
    const k = key[settings.sort];
    items = [...groups].map(([n, l]) => ({ n, l: l.sort((a, b) => natural(a.title, b.title)), k: k && Math.min(...l.map(k)) }))
      .sort((a, b) => k ? a.k - b.k : natural(a.n, b.n)).map(({ n, l }) => l.length > 1 ? stack(n, l) : card(l[0]));
  }
  $('grid').replaceChildren(...items);
  $('none').hidden = !!items.length; $('none').textContent = q ? `没有找到“${$('find').value.trim()}”` : '书架是空的。点“导入”，从“文件”App 里选漫画。';
  $('sort').value = settings.sort;
}
const read = b => { if (b.done) { b.at = 0; b.done = false; } open(b, () => books, render); };

async function space() {
  try {
    const e = await navigator.storage.estimate(), gb = n => n > 1e9 ? (n / 1e9).toFixed(1) + ' GB' : Math.round(n / 1e6) + ' MB';
    $('space').textContent = `${books.length} 本漫画，本机占用约 ${gb(books.reduce((s, b) => s + b.size, 0))}，还可用约 ${gb(e.quota - e.usage)}`;
  } catch { $('space').textContent = `${books.length} 本漫画`; }
}

let busy = false;
async function take(files) {
  files = [...files]; if (!files.length || busy) return;
  busy = true; $('busy').hidden = false; $('busymsg').textContent = '正在读取…';
  navigator.storage?.persist?.().catch(() => {});
  try {
    const { added, errors } = await importAll(files, books, s => $('busymsg').textContent = s);
    books.push(...added); series = null;
    if (errors.length) { $('errsum').textContent = added.length ? `已导入 ${added.length} 本，另有 ${errors.length} 项没有导入` : '没有导入'; $('errs').replaceChildren(...errors.map(e => el('li', '', e))); $('errbox').showModal(); }
  } finally { busy = false; $('busy').hidden = true; render(); space(); }
}
$('add').onclick = () => $('pick').click(); $('adddir').onclick = () => $('pickdir').click();
if (!('webkitdirectory' in HTMLInputElement.prototype)) $('adddir').hidden = true;
for (const id of ['pick', 'pickdir']) $(id).onchange = async e => { const f = [...e.target.files]; await take(f); e.target.value = ''; };
addEventListener('dragover', e => { e.preventDefault(); });
addEventListener('drop', e => { e.preventDefault(); if (!document.body.classList.contains('reading')) take(e.dataTransfer.files); });

$('find').oninput = render;
$('sort').onchange = e => { set('sort', e.target.value); render(); };
$('up').onclick = () => { series = null; render(); };

function edit(b) {
  editing = b; $('etitle').value = b.title; $('eseries').value = b.series;
  $('serieslist').replaceChildren(...[...new Set(books.map(x => x.series))].map(s => { const o = el('option'); o.value = s; return o; }));
  $('eread').textContent = b.done ? '标为未读' : '标为读完'; $('editbox').showModal();
}
$('editform').onsubmit = async e => {
  e.preventDefault(); const b = editing;
  b.title = $('etitle').value.trim() || b.title; b.series = $('eseries').value.trim() || b.title;
  await saveBook(b); $('editbox').close(); render();
};
$('eread').onclick = async () => { const b = editing; b.done = !b.done; if (!b.done) { b.at = 0; b.read = 0; } await saveBook(b); $('editbox').close(); render(); };
$('ecancel').onclick = () => $('editbox').close();
const ask = (msg, yes) => { $('askmsg').textContent = msg; $('askyes').onclick = async () => { $('askbox').close(); await yes(); render(); space(); }; $('askbox').showModal(); };
const kill = async b => { await removeBook(b.id); const u = urls.get(b.id); if (u) URL.revokeObjectURL(u); urls.delete(b.id); books = books.filter(x => x !== b); };
$('edel').onclick = () => { const b = editing; $('editbox').close(); ask(`从这台 iPad 的书架删除《${b.title}》？“文件”App 里的原文件不受影响。`, () => kill(b)); };
$('drop').onclick = () => { const l = books.filter(b => b.series === series); ask(`删除整套《${series}》共 ${l.length} 本？“文件”App 里的原文件不受影响。`, async () => { for (const b of l) await kill(b); }); };
for (const b of document.querySelectorAll('[data-close]')) b.onclick = () => b.closest('dialog').close();

try {
  books = await allBooks();
  let first = true;
  try { first = !localStorage.getItem('manga-guide'); localStorage.setItem('manga-guide', '1'); } catch {}
  if (first && !books.length) books.push(await addGuide());
} catch (e) {
  $('warnbox').hidden = false;
}
render(); space();
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
