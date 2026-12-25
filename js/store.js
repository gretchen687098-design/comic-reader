// Books' metadata and files live in IndexedDB on this iPad. Settings live in localStorage.
let dbp;
const open = () => dbp ||= new Promise((ok, no) => {
  const r = indexedDB.open('manga-shelf', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('books', { keyPath: 'id' }); r.result.createObjectStore('files'); };
  r.onsuccess = () => ok(r.result);
  r.onerror = () => { dbp = null; no(r.error); };
});
const tx = async (mode, fn) => {
  const db = await open();
  return new Promise((ok, no) => {
    const t = db.transaction(['books', 'files'], mode);
    const r = fn(t.objectStore('books'), t.objectStore('files'));
    t.oncomplete = () => ok(r?.result);
    t.onerror = t.onabort = () => no(t.error || Error('存储失败'));
  });
};
export const allBooks = () => tx('readonly', b => b.getAll());
export const saveBook = book => tx('readwrite', b => b.put(book));
export const addBook = (book, blob) => tx('readwrite', (b, f) => { f.put(blob, book.id); return b.put(book); });
export const removeBook = id => tx('readwrite', (b, f) => { f.delete(id); return b.delete(id); });
export const getFile = id => tx('readonly', (b, f) => f.get(id));

const defaults = { sort: 'recent', dir: 'rtl', fit: 'page', bg: 'black', dim: 0, warm: 0, crop: false, split: true, width: 100, anim: true };
export const settings = { ...defaults };
try { Object.assign(settings, JSON.parse(localStorage.getItem('manga-settings') || '{}')); } catch {}
export const set = (k, v) => {
  settings[k] = v;
  try { localStorage.setItem('manga-settings', JSON.stringify(settings)); } catch {}
};
