import type { Cut } from "@/app/lib/detailChunks";

/** Decodes the picture and cuts it up here, so the page keeps animating meanwhile. Posts null on failure. */
self.onmessage = async ({ data }: MessageEvent<{ picture: Blob; cuts: Cut[] }>) => {
  try {
    const whole = await createImageBitmap(data.picture);
    const chunks = await Promise.all(data.cuts.map((cut) => createImageBitmap(whole, cut.x, cut.y, cut.width, cut.height)));
    whole.close();
    self.postMessage(chunks, { transfer: chunks });
  } catch {
    self.postMessage(null);
  }
};
