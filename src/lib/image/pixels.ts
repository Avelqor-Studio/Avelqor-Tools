// Straight-alpha RGBA pixel buffers, as `getImageData` returns and `putImageData` takes them.

export interface Size {
  readonly width: number;
  readonly height: number;
}

/** A rectangle in an image, in pixels. */
export interface Rect extends Size {
  readonly x: number;
  readonly y: number;
}

export interface Pixels extends Size {
  /** width × height × 4 bytes, straight (not premultiplied) alpha. */
  readonly data: Uint8ClampedArray<ArrayBuffer>;
}

/** True when any pixel is not fully opaque. */
export function hasTransparency(data: Uint8ClampedArray): boolean {
  for (let i = 3; i < data.length; i += 4) if (data[i] !== 255) return true;
  return false;
}

/** Composites every pixel over white and makes it opaque, in place (JPG output). */
export function flattenOnWhite(data: Uint8ClampedArray): void {
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3] ?? 255;
    if (alpha === 255) continue;
    const white = 255 - alpha;
    for (let j = i; j < i + 3; j++) data[j] = ((data[j] ?? 0) * alpha) / 255 + white;
    data[i + 3] = 255;
  }
}
