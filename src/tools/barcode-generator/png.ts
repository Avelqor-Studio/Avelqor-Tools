// The barcode as a PNG file. The layout is drawn on a canvas only to rasterize it (the text needs a
// font renderer); the pixels are read back and written by the site's own PNG encoder, as the QR
// pages do, because the canvas encoder has been seen to stall for seconds. Loaded on the first
// PNG download, so the page's initial script does not carry it.
import type { BarcodeLayout } from "../../lib/barcode/render";
import { rgbaPng } from "../../lib/qr/png";

export function barcodePng(layout: BarcodeLayout): Blob {
  const width = Math.ceil(layout.width);
  const height = Math.ceil(layout.height);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("no 2D canvas");
  context.fillStyle = layout.paper;
  context.fillRect(0, 0, width, height);
  context.fillStyle = layout.ink;
  // Whole pixels: the bars and the module width are whole numbers, so no edge is blurred.
  for (const bar of layout.bars) {
    context.fillRect(bar.x, bar.y, bar.width, Math.round(bar.height));
  }
  context.textAlign = "center";
  context.textBaseline = "alphabetic";
  for (const label of layout.labels) {
    context.font = `${label.size}px ${layout.font}`;
    context.fillText(label.text, label.x, label.y);
  }
  const pixels = context.getImageData(0, 0, width, height).data;
  return new Blob([rgbaPng(pixels, width, height).slice()], { type: "image/png" });
}
