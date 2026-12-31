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

/** The photo turned clockwise by quarter turns: a card photographed sideways or upside down. */
function turned(canvas: HTMLCanvasElement, quarters: number): HTMLCanvasElement {
  if (quarters === 0) return canvas;
  const out = document.createElement("canvas");
  const sideways = quarters % 2 === 1;
  out.width = sideways ? canvas.height : canvas.width;
  out.height = sideways ? canvas.width : canvas.height;
  const ctx = out.getContext("2d")!;
  ctx.translate(out.width / 2, out.height / 2);
  ctx.rotate((quarters * Math.PI) / 2);
  ctx.drawImage(canvas, -canvas.width / 2, -canvas.height / 2);
  return out;
}

/**
 * `only`: the characters that can be there (machine-readable zone), any by default. `rows`: a
 * table, read line by line across its columns (back of a licence) instead of column by column.
 * `found`: straightens a tilted photo, and turns it by quarter turns until the text is the one
 * looked for (the last text read when it never is).
 */
export async function readText(
  canvas: HTMLCanvasElement,
  { only, rows, found }: { only?: string; rows?: boolean; found?: (text: string) => boolean } = {},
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
    if (!found) return (await worker.recognize(canvas)).data.text;
    let text = "";
    for (const quarters of [0, 1, 3, 2]) {
      text = (await worker.recognize(turned(canvas, quarters), { rotateAuto: true })).data.text;
      if (found(text)) break;
    }
    return text;
  } finally {
    await worker.terminate();
  }
}

/** Letters, digits and filler of a machine-readable zone. */
export const MRZ_CHARACTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<";
