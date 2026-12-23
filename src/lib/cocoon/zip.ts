/** 압축 없는 zip — PNG 는 이미 압축돼 있다. 파일 이름은 UTF-8 */
const T = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = (b: Uint8Array) => { let c = ~0; for (const v of b) c = T[(c ^ v) & 255] ^ (c >>> 8); return ~c >>> 0; };

export function zip(files: { name: string; data: Uint8Array }[], at = new Date()): Uint8Array {
  const enc = new TextEncoder(), body: Uint8Array[] = [], dir: Uint8Array[] = [];
  const time = (at.getHours() << 11) | (at.getMinutes() << 5) | (at.getSeconds() >> 1), date = ((at.getFullYear() - 1980) << 9) | ((at.getMonth() + 1) << 5) | at.getDate();
  let o = 0;
  for (const f of files) {
    const nm = enc.encode(f.name), sum = crc(f.data);
    const head = (size: number, central: boolean) => {
      const b = new Uint8Array(size + nm.length), v = new DataView(b.buffer), k = central ? 2 : 0;
      v.setUint32(0, central ? 0x02014b50 : 0x04034b50, true); if (central) v.setUint16(4, 20, true);
      v.setUint16(4 + k, 20, true); v.setUint16(6 + k, 0x800, true); v.setUint16(10 + k, time, true); v.setUint16(12 + k, date, true);
      v.setUint32(14 + k, sum, true); v.setUint32(18 + k, f.data.length, true); v.setUint32(22 + k, f.data.length, true); v.setUint16(26 + k, nm.length, true);
      if (central) v.setUint32(42, o, true);
      b.set(nm, size); return b;
    };
    dir.push(head(46, true)); const l = head(30, false); body.push(l, f.data); o += l.length + f.data.length;
  }
  const size = dir.reduce((a, b) => a + b.length, 0), end = new Uint8Array(22), v = new DataView(end.buffer);
  v.setUint32(0, 0x06054b50, true); v.setUint16(8, files.length, true); v.setUint16(10, files.length, true); v.setUint32(12, size, true); v.setUint32(16, o, true);
  const all = [...body, ...dir, end], out = new Uint8Array(all.reduce((a, b) => a + b.length, 0));
  let p = 0; for (const b of all) { out.set(b, p); p += b.length; }
  return out;
}
