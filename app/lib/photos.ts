import fs from "fs";
import path from "path";

export interface Photo {
  src: string;
  /** 640px preview from /public/thumbs (see scripts/generate-thumbs.ts); falls back to src */
  thumb: string;
  alt: string;
}

export function getPhotos(): Photo[] {
  const publicDir = path.join(process.cwd(), "public");
  const extensions = [".jpg", ".jpeg", ".png", ".webp", ".avif"];

  try {
    const files = fs.readdirSync(publicDir, { withFileTypes: true });
    return files
      .filter((entry) => {
        const ext = path.extname(entry.name).toLowerCase();
        return entry.isFile() && extensions.includes(ext);
      })
      .map((entry) => entry.name)
      .sort()
      .map((file) => {
        const thumbName = `${path.basename(file, path.extname(file))}.webp`;
        const hasThumb = fs.existsSync(path.join(publicDir, "thumbs", thumbName));
        return {
          src: `/${file}`,
          thumb: hasThumb ? `/thumbs/${thumbName}` : `/${file}`,
          alt: "Mihai & Alesia",
        };
      });
  } catch {
    return [];
  }
}
