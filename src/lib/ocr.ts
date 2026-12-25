/** Reads the text off a receipt photo, entirely in the browser. The photo is not sent anywhere. */

/** Upright, sensibly sized, grey and higher contrast: much easier to read than a raw phone photo. */
async function prepare(file: File): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1800 / bmp.width, 3200 / bmp.height, 2);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  const g = canvas.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  const img = g.getImageData(0, 0, canvas.width, canvas.height);
  const px = img.data;
  const hist = new Array(256).fill(0);
  for (let i = 0; i < px.length; i += 4) {
    const v = Math.round(px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114);
    px[i] = v;
    hist[v]++;
  }
  // stretch between the 2nd and 98th percentile
  const total = canvas.width * canvas.height;
  let lo = 0, hi = 255;
  for (let n = 0; lo < 255 && (n += hist[lo]) < total * 0.02; ) lo++;
  for (let n = 0; hi > 0 && (n += hist[hi]) < total * 0.02; ) hi--;
  const range = Math.max(1, hi - lo);
  for (let i = 0; i < px.length; i += 4) px[i] = px[i + 1] = px[i + 2] = ((px[i] - lo) * 255) / range;
  g.putImageData(img, 0, 0);
  return canvas;
}

export async function readReceiptText(file: File, onProgress: (share: number) => void): Promise<string> {
  const [{ createWorker, PSM }, image] = await Promise.all([import("tesseract.js"), prepare(file)]);
  const base = `${location.origin}/ocr`;
  const worker = await createWorker("eng", 1, {
    workerPath: `${base}/worker.min.js`,
    corePath: base,
    langPath: base,
    logger: (m) => m.status === "recognizing text" && onProgress(m.progress),
  });
  try {
    // a receipt is one column of lines; keep the gaps between names and prices
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK, preserve_interword_spaces: "1" });
    const { data } = await worker.recognize(image);
    return data.text;
  } finally {
    await worker.terminate();
  }
}
