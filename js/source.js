// One interface over ZIP-based and PDF books: page(i) -> Blob.
import { readZip, readEntry } from './zip.js';
export const IMG = /\.(jpe?g|png|gif|webp|avif|bmp|svg)$/i;
const MIME = { jpg: 'jpeg', svg: 'svg+xml' };
export const mime = n => { const e = n.split('.').pop().toLowerCase(); return 'image/' + (MIME[e] || e); };

let pdfjs;
export async function openPdf(blob) {
  if (!pdfjs) {
    pdfjs = await import('../vendor/pdf.min.js');
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdf.worker.min.js', import.meta.url).href;
  }
  const range = new pdfjs.PDFDataRangeTransport(blob.size, null);
  range.requestDataRange = (a, b) => blob.slice(a, b).arrayBuffer().then(x => range.onDataRange(a, new Uint8Array(x)));
  return pdfjs.getDocument({ range, length: blob.size, disableAutoFetch: true, disableStream: true }).promise;
}
export async function renderPdf(doc, i, box) {
  const pg = await doc.getPage(i + 1), v = pg.getViewport({ scale: 1 });
  const vp = pg.getViewport({ scale: box / Math.max(v.width, v.height) });
  const c = document.createElement('canvas');
  c.width = vp.width; c.height = vp.height;
  await pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
  const b = await new Promise(r => c.toBlob(r, 'image/jpeg', .9));
  c.width = c.height = 0; pg.cleanup();
  return b;
}
export async function openSource(book, blob) {
  if (book.kind === 'pdf') {
    const doc = await openPdf(blob);
    return { page: i => renderPdf(doc, i, 2600), close: () => doc.destroy() };
  }
  const map = new Map((await readZip(blob)).map(e => [e.name, e]));
  return {
    page: async i => { const n = book.pages[i]; return new Blob([await readEntry(blob, map.get(n))], { type: mime(n) }); },
    close() {},
  };
}
