/** The made-up factory only needs names that look like commit ids and never change: no cryptography is involved. */
export function createHash(algorithm: string) {
  let text = '';
  const hash = {
    update(part: string) { text += part; return hash; },
    digest() {
      let out = '';
      for (let seed = 0; out.length < 64; seed++) {
        let h = 0x811c9dc5 ^ Math.imul(seed + 1, 0x9e3779b1);
        for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
        h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
        h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
        out += ((h ^ (h >>> 16)) >>> 0).toString(16).padStart(8, '0');
      }
      return out.slice(0, algorithm === 'sha1' ? 40 : 64);
    },
  };
  return hash;
}
