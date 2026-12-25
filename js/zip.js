// Minimal ZIP reader/writer that works on Blobs, so a 1 GB book is never loaded into memory at once.
import { inflateSync } from '../vendor/inflate.js';

const utf8 = new TextDecoder('utf-8', { fatal: true });
const decodeName = b => {
  try { return utf8.decode(b); } catch { return new TextDecoder('gb18030').decode(b); }
};
const buf = b => b.arrayBuffer();

export async function readZip(blob) {
  const tailLen = Math.min(blob.size, 65557);
  const tail = new DataView(await buf(blob.slice(blob.size - tailLen)));
  let p = tailLen - 22;
  while (p >= 0 && tail.getUint32(p, true) !== 0x06054b50) p--;
  if (p < 0) throw Error('压缩包不完整或已损坏');
  const size = tail.getUint32(p + 12, true), off = tail.getUint32(p + 16, true);
  if (off === 0xffffffff) throw Error('暂不支持超过 4GB 的压缩包');
  const ab = await buf(blob.slice(off, off + size)), d = new DataView(ab);
  const out = [];
  for (let i = 0; i + 46 <= ab.byteLength && d.getUint32(i, true) === 0x02014b50;) {
    const n = d.getUint16(i + 28, true), x = d.getUint16(i + 30, true), c = d.getUint16(i + 32, true);
    out.push({
      name: decodeName(new Uint8Array(ab, i + 46, n)).replace(/\\/g, '/'),
      locked: !!(d.getUint16(i + 8, true) & 1),
      method: d.getUint16(i + 10, true),
      csize: d.getUint32(i + 20, true),
      size: d.getUint32(i + 24, true),
      off: d.getUint32(i + 42, true),
    });
    i += 46 + n + x + c;
  }
  return out;
}

const start = async (blob, e) => {
  const h = new DataView(await buf(blob.slice(e.off, e.off + 30)));
  return e.off + 30 + h.getUint16(26, true) + h.getUint16(28, true);
};

/** Entry as a Blob. With `head`, stored entries return only their first `head` bytes. */
export async function readEntry(blob, e, head) {
  if (e.locked) throw Error('压缩包有密码，请先解密');
  const s = await start(blob, e);
  if (e.method === 0) return blob.slice(s, s + Math.min(e.csize, head || Infinity));
  if (e.method !== 8) throw Error('压缩包使用了不支持的压缩方式');
  const raw = new Uint8Array(await buf(blob.slice(s, s + e.csize)));
  return new Blob([inflateSync(raw, { out: new Uint8Array(e.size) })]);
}

const T = new Uint32Array(256).map((_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});
const crc = a => { let c = -1; for (let i = 0; i < a.length; i++) c = T[(c ^ a[i]) & 255] ^ (c >>> 8); return ~c >>> 0; };

/** Uncompressed ZIP from [{name, blob}]. Images are already compressed. */
export async function makeZip(files) {
  const parts = [], dir = [], enc = new TextEncoder();
  let off = 0, dirSize = 0;
  for (const f of files) {
    const name = enc.encode(f.name), sum = crc(new Uint8Array(await buf(f.blob))), n = f.blob.size;
    const L = new DataView(new ArrayBuffer(30)), C = new DataView(new ArrayBuffer(46));
    L.setUint32(0, 0x04034b50, true); C.setUint32(0, 0x02014b50, true); C.setUint16(4, 20, true);
    for (const [v, o] of [[L, 4], [C, 6]]) {
      v.setUint16(o, 20, true); v.setUint16(o + 2, 0x800, true); v.setUint16(o + 8, 0x21, true);
      v.setUint32(o + 10, sum, true); v.setUint32(o + 14, n, true); v.setUint32(o + 18, n, true);
      v.setUint16(o + 22, name.length, true);
    }
    C.setUint32(42, off, true);
    parts.push(L.buffer, name, f.blob); dir.push(C.buffer, name);
    off += 30 + name.length + n; dirSize += 46 + name.length;
    if (off > 0xfffffff0) throw Error('单本超过 4GB，请拆分后再导入');
  }
  const E = new DataView(new ArrayBuffer(22));
  E.setUint32(0, 0x06054b50, true); E.setUint16(8, files.length, true); E.setUint16(10, files.length, true);
  E.setUint32(12, dirSize, true); E.setUint32(16, off, true);
  return new Blob([...parts, ...dir, E.buffer]);
}
