// Text of a photo, read in the browser with tesseract.js (files served from /ocr): the photo never
// leaves the device. Browser only.

/** Longest side of the photo: readable for the text recognition, light to send. */
const MAX_SIDE = 2000;

export async function photoCanvas(file: File): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode(); // the browser applies the photo's EXIF orientation
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * `only`: the characters that can be there (machine-readable zone), any by default. `rows`: a
 * table, read line by line across its columns (back of a licence) instead of column by column.
 */
export async function readText(
  canvas: HTMLCanvasElement,
  { only, rows }: { only?: string; rows?: boolean } = {},
): Promise<string> {
  const { createWorker, PSM } = await import("tesseract.js");
  const worker = await createWorker("fra", 1, {
    workerPath: "/ocr/worker.min.js",
    corePath: "/ocr",
    langPath: "/ocr/lang",
    workerBlobURL: false,
  });
  try {
    if (only) await worker.setParameters({ tessedit_char_whitelist: only });
    if (rows) await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
    return (await worker.recognize(canvas)).data.text;
  } finally {
    await worker.terminate();
  }
}

/** Letters, digits and filler of a machine-readable zone. */
export const MRZ_CHARACTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<";
