// SPEC §6.2: "upload the real exam's question images (or a PDF split into pages)". The PDF is
// rendered in her browser (pdf.js, loaded only when she picks a PDF), one WebP image per page; the
// server never parses PDFs and gets the same images as any other upload.

const SCALE = 2; // sharp enough for small print in a phone-sized exam screen
const MAX_PAGES = 60;

export async function pdfToImages(file: File, onPage?: (done: number, total: number) => void): Promise<File[]> {
  const pdfjs = await import("pdfjs-dist");
  if (!pdfjs.GlobalWorkerOptions.workerPort) {
    pdfjs.GlobalWorkerOptions.workerPort = new Worker(new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url), { type: "module" });
  }
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const doc = await task.promise;
  try {
    const total = Math.min(doc.numPages, MAX_PAGES);
    const base = file.name.replace(/\.pdf$/i, "") || "page";
    const out: File[] = [];
    for (let n = 1; n <= total; n++) {
      const page = await doc.getPage(n);
      const viewport = page.getViewport({ scale: SCALE });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("canvas");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport }).promise;
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.9));
      if (!blob) throw new Error("toBlob");
      out.push(new File([blob], `${base}-${String(n).padStart(3, "0")}.webp`, { type: "image/webp" }));
      page.cleanup();
      onPage?.(n, total);
    }
    return out;
  } finally {
    await task.destroy();
  }
}
