// Puts the receipt reader's files in public/ocr so the browser loads them from our own site
// (no third-party CDN). Runs before `dev` and `build`.
import { copyFileSync, mkdirSync } from "node:fs";

const files = [
  "tesseract.js/dist/worker.min.js",
  "tesseract.js-core/tesseract-core-lstm.wasm.js",
  "tesseract.js-core/tesseract-core-simd-lstm.wasm.js",
  "tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js",
  "@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz",
];
mkdirSync("public/ocr", { recursive: true });
for (const f of files) copyFileSync(`node_modules/${f}`, `public/ocr/${f.split("/").pop()}`);
