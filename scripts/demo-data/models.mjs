/**
 * Hình khối mẫu: dựng lưới tam giác kín → STL nhị phân + ảnh PNG render từ CHÍNH lưới đó
 * (ảnh khớp tệp, không mượn ảnh ngoài). Không phụ thuộc thư viện nào.
 */
import { deflateSync } from 'node:zlib';

const TAU = Math.PI * 2;

/** Nối các vòng cùng số điểm thành mặt kín (vòng cuối nối lại vòng đầu ⇒ khối kín có thành). */
function loft(rings) {
  const tris = [];
  for (let i = 0; i < rings.length; i += 1) {
    const a = rings[i];
    const b = rings[(i + 1) % rings.length];
    for (let j = 0; j < a.length; j += 1) {
      const k = (j + 1) % a.length;
      tris.push([a[j], a[k], b[k]], [a[j], b[k], b[j]]);
    }
  }
  return tris.filter(([p, q, r]) => String(p) !== String(q) && String(q) !== String(r) && String(p) !== String(r));
}

const ring = (n, z, radius) => Array.from({ length: n }, (_, j) => {
  const t = (j / n) * TAU;
  const r = radius(t);
  return [r * Math.cos(t), r * Math.sin(t), z];
});

/** Khối tròn xoay từ biên dạng [bán kính, cao]; bán kính 0 = nằm trên trục. */
const lathe = (profile, n = 96, wave = () => 1) =>
  loft(profile.map(([r, z]) => ring(n, z, (t) => r * wave(t, z))));

/** Đùn biên dạng 2D (x,z) theo trục y; nắp cắt bằng ear-clipping. */
function extrude(poly, width) {
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const idx = poly.map((_, i) => i);
  const caps = [];
  while (idx.length > 2) {
    const ear = idx.findIndex((v, i) => {
      const [a, b, c] = [idx[(i + idx.length - 1) % idx.length], v, idx[(i + 1) % idx.length]].map((x) => poly[x]);
      return cross(a, b, c) > 0 && !idx.some((x) => {
        const p = poly[x];
        return p !== a && p !== b && p !== c && cross(a, b, p) >= 0 && cross(b, c, p) >= 0 && cross(c, a, p) >= 0;
      });
    });
    if (ear < 0) throw new Error('Biên dạng không cắt được');
    caps.push([idx[(ear + idx.length - 1) % idx.length], idx[ear], idx[(ear + 1) % idx.length]]);
    idx.splice(ear, 1);
  }
  const at = (i, y) => [poly[i][0], y, poly[i][1]];
  const tris = [];
  for (const [a, b, c] of caps) {
    tris.push([at(a, 0), at(b, 0), at(c, 0)], [at(a, width), at(c, width), at(b, width)]);
  }
  poly.forEach((_, i) => {
    const j = (i + 1) % poly.length;
    tris.push([at(i, 0), at(i, width), at(j, width)], [at(i, 0), at(j, width), at(j, 0)]);
  });
  return tris;
}

function gear() {
  const n = 24 * 8;
  const outer = (t) => ([23, 27, 27, 27, 23, 23, 23, 23][Math.round((t / TAU) * n) % 8]);
  return loft([ring(n, 0, () => 5), ring(n, 0, outer), ring(n, 8, outer), ring(n, 8, () => 5)]);
}

function arc(cx, cz, r, from, to, steps) {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = from + ((to - from) * i) / steps;
    return [cx + r * Math.cos(t), cz + r * Math.sin(t)];
  });
}

const SHAPES = {
  vase: () => lathe([[0, 0], [28, 0], [42, 70], [39, 70], [26, 4], [0, 4]], 96, (t, z) => 1 + 0.07 * Math.sin(8 * t + z / 11)),
  gear,
  stand: () => extrude([[0, 0], [90, 0], [90, 6], [52, 6], [78, 88], [70, 91], [42, 6], [14, 6], [14, 18], [6, 18], [6, 6], [0, 6]], 70),
  clip: () => extrude([...arc(0, 0, 14, 0.7, TAU - 0.7, 48), ...arc(0, 0, 8, TAU - 0.7, 0.7, 48)], 16),
  coaster: () => lathe([[0, 0], [46, 0], [46, 8], [42, 8], [40, 4], [0, 4]]),
  spacer: () => lathe([[5.2, 0], [12, 0], [12, 8], [5.2, 8]]),
  bowl: () => lathe([[0, 0], [45, 0], [55, 28], [51, 28], [42, 5], [0, 5]]),
};

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const normal = ([a, b, c]) => {
  const u = sub(b, a);
  const v = sub(c, a);
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const l = Math.hypot(...n) || 1;
  return n.map((x) => x / l);
};

/** Lật toàn bộ mặt nếu thể tích có dấu âm (pháp tuyến đang quay vào trong). */
function outward(tris) {
  const volume = tris.reduce((s, [a, b, c]) => s
    + a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0]), 0);
  return volume < 0 ? tris.map(([a, b, c]) => [a, c, b]) : tris;
}

function toStl(tris) {
  const out = Buffer.alloc(84 + tris.length * 50);
  out.writeUInt32LE(tris.length, 80);
  tris.forEach((t, i) => {
    [normal(t), ...t].flat().forEach((v, k) => out.writeFloatLE(v, 84 + i * 50 + k * 4));
  });
  return out;
}

/** Chiếu song song nhìn từ trên-trước, z-buffer, đổ bóng phẳng. */
function toPng(tris, size = 800) {
  const [ay, ax] = [-0.6, 0.62];
  const view = ([x, y, z]) => {
    const x1 = x * Math.cos(ay) - y * Math.sin(ay);
    const y1 = x * Math.sin(ay) + y * Math.cos(ay);
    return [x1, z * Math.cos(ax) + y1 * Math.sin(ax), y1 * Math.cos(ax) - z * Math.sin(ax)]; // ngang, cao, sâu
  };
  const faces = tris.map((t) => t.map(view));
  const pts = faces.flat();
  const min = [0, 1].map((i) => Math.min(...pts.map((p) => p[i])));
  const max = [0, 1].map((i) => Math.max(...pts.map((p) => p[i])));
  const scale = (size * 0.74) / Math.max(max[0] - min[0], max[1] - min[1]);
  const screen = (p) => [
    size / 2 + (p[0] - (min[0] + max[0]) / 2) * scale,
    size / 2 - (p[1] - (min[1] + max[1]) / 2) * scale,
    p[2],
  ];
  const rgb = Buffer.alloc(size * size * 3);
  for (let i = 0; i < rgb.length; i += 3) rgb.set([243, 240, 234], i);
  const depth = new Float64Array(size * size).fill(Infinity);
  for (const face of faces) {
    const [a, b, c] = face.map(screen);
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (Math.abs(area) < 1e-9) continue;
    const n = normal(face);
    const light = 0.45 + 0.55 * Math.abs(n[0] * -0.35 + n[1] * 0.55 - n[2] * 0.76);
    const color = [232, 122, 62].map((v) => Math.min(255, Math.round(v * light)));
    for (let y = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))); y <= Math.min(size - 1, Math.ceil(Math.max(a[1], b[1], c[1]))); y += 1) {
      for (let x = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))); x <= Math.min(size - 1, Math.ceil(Math.max(a[0], b[0], c[0]))); x += 1) {
        const w0 = ((b[0] - x) * (c[1] - y) - (b[1] - y) * (c[0] - x)) / area;
        const w1 = ((c[0] - x) * (a[1] - y) - (c[1] - y) * (a[0] - x)) / area;
        const w2 = 1 - w0 - w1;
        if (w0 < -1e-6 || w1 < -1e-6 || w2 < -1e-6) continue;
        const d = w0 * a[2] + w1 * b[2] + w2 * c[2];
        if (d >= depth[y * size + x]) continue;
        depth[y * size + x] = d;
        rgb.set(color, (y * size + x) * 3);
      }
    }
  }
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    let crc = 0xffffffff;
    for (const byte of body) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE((crc ^ 0xffffffff) >>> 0, out.length - 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const rows = Buffer.alloc(size * (size * 3 + 1));
  for (let y = 0; y < size; y += 1) rgb.copy(rows, y * (size * 3 + 1) + 1, y * size * 3, (y + 1) * size * 3);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

export function buildModels() {
  return Object.fromEntries(Object.entries(SHAPES).map(([key, shape]) => {
    const tris = outward(shape());
    const dims = [0, 1, 2].map((i) => {
      const values = tris.flat().map((p) => p[i]);
      return Math.round(Math.max(...values) - Math.min(...values));
    });
    return [key, { stl: toStl(tris), png: toPng(tris), dims: `${dims.join(' × ')} mm`, tris }];
  }));
}
