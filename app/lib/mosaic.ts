import fs from "fs";
import path from "path";

export interface Mosaic {
  cols: number;
  rows: number;
  /** The same mosaic at several pixel widths, smallest first */
  sources: { src: string; width: number }[];
  /** A blurred, sepia hint of the picture, as a data URI */
  ghost: string;
}

/** The hero photo mosaic built by scripts/generate-mosaic.ts, if it exists */
export function getMosaic(): Mosaic | null {
  try {
    const dir = path.join(process.cwd(), "public", "mosaic");
    const { cols, rows, widths, ghost } = JSON.parse(fs.readFileSync(path.join(dir, "meta.json"), "utf8"));
    const sources = (widths as number[])
      .filter((width) => fs.existsSync(path.join(dir, `mosaic-${width}.webp`)))
      .sort((a, b) => a - b)
      .map((width) => ({ src: `/mosaic/mosaic-${width}.webp`, width }));
    return sources.length > 0 ? { cols, rows, sources, ghost } : null;
  } catch {
    return null;
  }
}
