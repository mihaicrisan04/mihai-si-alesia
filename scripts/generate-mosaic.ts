import fs from "fs";
import path from "path";
import sharp from "sharp";

// Builds the hero photo mosaic: the TARGET picture redrawn out of every gallery
// photo in /public plus the mosaic-only photos under /photos (any depth). Writes the finished mosaic into /public/mosaic at several sizes
// (the hero picks one and slices it into falling tiles) plus meta.json, which also carries a tiny preview.
// /photos is local-only, so the output is committed: run `bun run mosaic` by hand.

/** The picture the mosaic forms. Path relative to the project root. */
const TARGET = "public/IMG_8724.webp";
const COLS = 60;
/** Each tile is compared to its cell on a SIG x SIG colour grid */
const SIG = 4;
/** Tile edge of each written size; the hero loads the smallest one that covers the screen */
const TILE_SIZES = [16, 24, 32, 64];
/** Photos are decoded once at this size; must be a multiple of SIG */
const BASE_PX = Math.max(...TILE_SIZES);
/** Blur of the loading preview, in tiles, and the tone it is printed in */
const GHOST_BLUR = 4;
const GHOST_TINT = "#a08468";
/** How far a tile's colours are pulled toward its cell (0 = untouched photo, 1 = full match) */
const TINT = 0.75;
/** The same photo is discouraged within this many cells of itself */
const REPEAT_RADIUS = 4;
const REPEAT_PENALTY = 4000;
/** Cost added per earlier use of a photo, so the whole collection gets a turn */
const REUSE_PENALTY = 600;
const QUALITY = 80;

const root = process.cwd();
const publicDir = path.join(root, "public");
const outDir = path.join(publicDir, "mosaic");
const extensions = [".jpg", ".jpeg", ".png", ".webp", ".avif"];

const isPhoto = (e: fs.Dirent) => e.isFile() && extensions.includes(path.extname(e.name).toLowerCase());
const galleryPhotos = fs.readdirSync(publicDir, { withFileTypes: true }).filter(isPhoto);
const extraDir = path.join(root, "photos");
const extraPhotos = fs.existsSync(extraDir)
  ? fs.readdirSync(extraDir, { withFileTypes: true, recursive: true }).filter(isPhoto)
  : [];
const photoFiles = [...galleryPhotos, ...extraPhotos].map((e) => path.join(e.parentPath, e.name)).sort();

if (photoFiles.length === 0) {
  console.log("mosaic: no photos, skipped");
  process.exit(0);
}

const targetPath = path.join(root, TARGET);
const imagePath = (width: number) => path.join(outDir, `mosaic-${width}.webp`);
const widths = TILE_SIZES.map((tilePx) => COLS * tilePx);
const outMeta = path.join(outDir, "meta.json");

const rawRgb = (file: string, width: number, height: number) =>
  sharp(file).rotate().resize(width, height, { fit: "cover" }).removeAlpha().raw().toBuffer();

const squareRgb = (size: number) => ({ raw: { width: size, height: size, channels: 3 as const } });

/** Mean colour of each SIG x SIG block of a square region inside an RGB buffer */
function signature(buf: Buffer, bufWidth: number, x0: number, y0: number, size: number): number[] {
  const block = size / SIG;
  const sig: number[] = [];
  for (let by = 0; by < SIG; by++) {
    for (let bx = 0; bx < SIG; bx++) {
      const sum = [0, 0, 0];
      for (let y = 0; y < block; y++) {
        for (let x = 0; x < block; x++) {
          const i = ((y0 + by * block + y) * bufWidth + x0 + bx * block + x) * 3;
          sum[0] += buf[i];
          sum[1] += buf[i + 1];
          sum[2] += buf[i + 2];
        }
      }
      sig.push(...sum.map((s) => s / (block * block)));
    }
  }
  return sig;
}

function meanColor(sig: number[]): [number, number, number] {
  const mean: [number, number, number] = [0, 0, 0];
  sig.forEach((v, i) => (mean[i % 3] += v / (sig.length / 3)));
  return mean;
}

function distance(a: number[], b: number[]): number {
  let d = 0;
  for (let i = 0; i < a.length; i++) d += (a[i] - b[i]) ** 2;
  return d / (a.length / 3);
}

// Deterministic shuffle so rebuilding with the same photos gives the same mosaic
function mulberry32(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const targetMeta = await sharp(targetPath).metadata();
const rows = Math.round((COLS * targetMeta.height) / targetMeta.width);

const decoded = await Promise.all(
  photoFiles.map(async (file) => {
    try {
      const pixels = await rawRgb(file, BASE_PX, BASE_PX);
      const sig = signature(pixels, BASE_PX, 0, 0, BASE_PX);
      return { pixels, sig, mean: meanColor(sig) };
    } catch {
      console.warn(`mosaic: skipped unreadable ${path.relative(root, file)}`);
      return null;
    }
  }),
);
const tiles = decoded.filter((tile) => tile !== null);

const target = await rawRgb(targetPath, COLS * SIG, rows * SIG);
const cells = Array.from({ length: COLS * rows }, (_, i) => {
  const sig = signature(target, COLS * SIG, (i % COLS) * SIG, Math.floor(i / COLS) * SIG, SIG);
  return { sig, mean: meanColor(sig) };
});

const random = mulberry32(1);
const order = cells.map((_, i) => i);
for (let i = order.length - 1; i > 0; i--) {
  const j = Math.floor(random() * (i + 1));
  [order[i], order[j]] = [order[j], order[i]];
}

const chosen = new Int32Array(cells.length).fill(-1);
const uses = new Int32Array(tiles.length);
for (const cell of order) {
  const cx = cell % COLS;
  const cy = Math.floor(cell / COLS);
  const nearby = new Set<number>();
  for (let y = Math.max(0, cy - REPEAT_RADIUS); y <= Math.min(rows - 1, cy + REPEAT_RADIUS); y++) {
    for (let x = Math.max(0, cx - REPEAT_RADIUS); x <= Math.min(COLS - 1, cx + REPEAT_RADIUS); x++) {
      nearby.add(chosen[y * COLS + x]);
    }
  }

  let best = 0;
  let bestCost = Infinity;
  tiles.forEach((tile, t) => {
    // Compare shapes with the tile already tinted, as it will be drawn
    const shifted = tile.sig.map((v, i) => v + (cells[cell].mean[i % 3] - tile.mean[i % 3]) * TINT);
    const cost = distance(shifted, cells[cell].sig) + (nearby.has(t) ? REPEAT_PENALTY : 0) + uses[t] * REUSE_PENALTY;
    if (cost < bestCost) {
      bestCost = cost;
      best = t;
    }
  });
  chosen[cell] = best;
  uses[best]++;
}

async function writeMosaic(tilePx: number) {
  const width = COLS * tilePx;
  const height = rows * tilePx;
  const tilePixels = await Promise.all(
    tiles.map((tile) => sharp(tile.pixels, squareRgb(BASE_PX)).resize(tilePx, tilePx).raw().toBuffer()),
  );
  const out = Buffer.alloc(width * height * 3);

  cells.forEach((cell, c) => {
    const tile = tiles[chosen[c]];
    const pixels = tilePixels[chosen[c]];
    const shift = cell.mean.map((v, i) => (v - tile.mean[i]) * TINT);
    const x0 = (c % COLS) * tilePx;
    const y0 = Math.floor(c / COLS) * tilePx;
    for (let y = 0; y < tilePx; y++) {
      for (let x = 0; x < tilePx; x++) {
        const src = (y * tilePx + x) * 3;
        const dst = ((y0 + y) * width + x0 + x) * 3;
        for (let ch = 0; ch < 3; ch++) {
          out[dst + ch] = Math.max(0, Math.min(255, pixels[src + ch] + shift[ch]));
        }
      }
    }
  });

  await sharp(out, { raw: { width, height, channels: 3 } }).webp({ quality: QUALITY }).toFile(imagePath(width));
}

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });
await Promise.all(TILE_SIZES.map(writeMosaic));
// A blurred, sepia hint of the picture: small enough to ship inside the page and show while the mosaic loads
const ghostPixels = await sharp(imagePath(Math.min(...widths)))
  .resize(COLS, rows)
  .blur(GHOST_BLUR)
  .tint(GHOST_TINT)
  .webp({ quality: 70 })
  .toBuffer();
const ghost = `data:image/webp;base64,${ghostPixels.toString("base64")}`;
fs.writeFileSync(outMeta, JSON.stringify({ cols: COLS, rows, widths, ghost }));

const used = new Set(chosen).size;
console.log(`mosaic: ${COLS}x${rows} tiles from ${used}/${tiles.length} photos, most repeated ${Math.max(...uses)}x`);
