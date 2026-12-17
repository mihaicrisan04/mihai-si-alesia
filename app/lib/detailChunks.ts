export type Cut = { x: number; y: number; width: number; height: number };

/** Chunks stay for the life of the page, so replaying never downloads or decodes again */
const loadedChunks = new Map<string, ImageBitmap[]>();

function cutInWorker(picture: Blob, cuts: Cut[], signal: AbortSignal) {
  const worker = new Worker(new URL("./detailChunks.worker.ts", import.meta.url));
  const failed = new Error("Could not cut the detailed mosaic");
  return new Promise<ImageBitmap[]>((resolve, reject) => {
    worker.onmessage = ({ data }: MessageEvent<ImageBitmap[] | null>) => (data ? resolve(data) : reject(failed));
    worker.onerror = worker.onmessageerror = () => reject(failed);
    signal.addEventListener("abort", () => reject(signal.reason));
    worker.postMessage({ picture, cuts });
  }).finally(() => worker.terminate());
}

/**
 * Downloads the picture at `src` and returns one bitmap per cut. Decoding and cutting happen in a
 * worker; `signal` cancels both the download and the worker.
 */
export async function loadDetailChunks(src: string, cuts: Cut[], signal: AbortSignal) {
  const loaded = loadedChunks.get(src);
  if (loaded) return loaded;

  const response = await fetch(src, { signal });
  if (!response.ok) throw new Error(`Detailed mosaic failed to load: ${response.status}`);
  const chunks = await cutInWorker(await response.blob(), cuts, signal);
  loadedChunks.set(src, chunks);
  return chunks;
}
