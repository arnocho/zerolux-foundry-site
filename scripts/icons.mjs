// Draws the Z of the header as files, for the places that cannot read the SVG of the page:
// web/favicon.ico (browsers and crawlers that ask for it by name) and web/apple-touch-icon.png.
// Usage: node scripts/icons.mjs
import { writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';

const web = resolve(dirname(fileURLToPath(import.meta.url)), '../web');
// The two shapes of the mark, on its 100 by 100 grid, as in the symbol "z" of the pages.
const shapes = [
  { color: [0x21, 0x1f, 0x24], points: [[16, 7], [96, 7], [96, 28], [44, 70], [69, 70], [56, 93], [4, 93], [4, 72], [56, 30], [3, 30]] },
  { color: [0xff, 0x57, 0x0a], points: [[78, 70], [99, 70], [86, 93], [65, 93]] },
];

function inside([x, y], points) {
  let hit = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [ax, ay] = points[i], [bx, by] = points[j];
    if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) hit = !hit;
  }
  return hit;
}

// The mark fills `share` of a square of `size` pixels; `paper` is an opaque background, or none.
function draw(size, share, paper) {
  const pixels = Buffer.alloc(size * size * 4), grid = 4, scale = 100 / (size * share), margin = (1 - share) * 50 / share;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let red = 0, green = 0, blue = 0, cover = 0;
    for (let v = 0; v < grid; v++) for (let u = 0; u < grid; u++) {
      const point = [(x + (u + .5) / grid) * scale - margin, (y + (v + .5) / grid) * scale - margin];
      const shape = shapes.findLast(candidate => inside(point, candidate.points));
      if (!shape) continue;
      red += shape.color[0]; green += shape.color[1]; blue += shape.color[2]; cover++;
    }
    const at = (y * size + x) * 4, total = grid * grid;
    if (paper) {
      const rest = total - cover;
      pixels.set([(red + paper[0] * rest) / total, (green + paper[1] * rest) / total, (blue + paper[2] * rest) / total, 255].map(Math.round), at);
    } else if (cover) {
      pixels.set([red / cover, green / cover, blue / cover, 255 * cover / total].map(Math.round), at);
    }
  }
  return pixels;
}

function png(size, pixels) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]), frame = Buffer.alloc(8);
    frame.writeUInt32BE(data.length, 0);
    frame.writeUInt32BE(crc32(body), 4);
    return Buffer.concat([frame.subarray(0, 4), body, frame.subarray(4)]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0); header.writeUInt32BE(size, 4);
  header.set([8, 6, 0, 0, 0], 8); // Eight bits a channel, colour with transparency.
  const rows = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) pixels.copy(rows, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header), chunk('IDAT', deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

// An icon file is a list of pictures: here the same mark at the sizes browsers ask for.
function ico(sizes) {
  const pictures = sizes.map(size => png(size, draw(size, .94))), head = Buffer.alloc(6 + 16 * sizes.length);
  head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4);
  let offset = head.length;
  pictures.forEach((picture, index) => {
    const at = 6 + 16 * index;
    head.set([sizes[index], sizes[index], 0, 0], at);
    head.writeUInt16LE(1, at + 4); head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(picture.length, at + 8); head.writeUInt32LE(offset, at + 12);
    offset += picture.length;
  });
  return Buffer.concat([head, ...pictures]);
}

await writeFile(resolve(web, 'favicon.ico'), ico([16, 32, 48]));
// A home screen draws its own corners over an opaque square.
await writeFile(resolve(web, 'apple-touch-icon.png'), png(180, draw(180, .62, [255, 255, 255])));
console.log('web: favicon.ico, apple-touch-icon.png');
