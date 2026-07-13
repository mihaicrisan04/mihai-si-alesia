import fs from "fs";
import path from "path";
import sharp from "sharp";

// Generates 640px-wide WebP thumbnails for every photo in /public into
// /public/thumbs. Thumbnails feed the gallery grids; the zoom modal still
// loads the original. Incremental: skips thumbs newer than their source.

const THUMB_WIDTH = 640;
const QUALITY = 75;

const publicDir = path.join(process.cwd(), "public");
const thumbsDir = path.join(publicDir, "thumbs");
const extensions = [".jpg", ".jpeg", ".png", ".webp", ".avif"];

fs.mkdirSync(thumbsDir, { recursive: true });

const files = fs
  .readdirSync(publicDir, { withFileTypes: true })
  .filter((e) => e.isFile() && extensions.includes(path.extname(e.name).toLowerCase()))
  .map((e) => e.name);

let generated = 0;
let skipped = 0;

for (const file of files) {
  const src = path.join(publicDir, file);
  const outName = `${path.basename(file, path.extname(file))}.webp`;
  const out = path.join(thumbsDir, outName);

  if (fs.existsSync(out) && fs.statSync(out).mtimeMs >= fs.statSync(src).mtimeMs) {
    skipped++;
    continue;
  }

  await sharp(src)
    .resize({ width: THUMB_WIDTH, withoutEnlargement: true })
    .webp({ quality: QUALITY })
    .toFile(out);
  generated++;
}

// Drop thumbs whose source photo was deleted
const sourceNames = new Set(files.map((f) => `${path.basename(f, path.extname(f))}.webp`));
for (const thumb of fs.readdirSync(thumbsDir)) {
  if (!sourceNames.has(thumb)) {
    fs.unlinkSync(path.join(thumbsDir, thumb));
  }
}

console.log(`thumbs: ${generated} generated, ${skipped} up to date`);
