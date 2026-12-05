// A small synchronous deflate (RFC 1951) for the QR PNG: LZ77 with a hash chain, written
// with the fixed Huffman codes in one block. No browser API and no dependency, so a download never
// waits on an encoder. QR pictures are long runs and repeated rows, which LZ77 alone shrinks by
// two orders of magnitude; dynamic Huffman tables would add little here.

const WINDOW = 32768;
const MIN_MATCH = 3;
const MAX_MATCH = 258;
/** Positions tried per match: enough for repeated rows, cheap on long runs. */
const MAX_CHAIN = 24;
/** Inside a longer match only its first positions are hashed (zlib's max_insert_length idea). */
const MAX_INSERT = 16;
const HASH_BITS = 15;
const HASH_SIZE = 1 << HASH_BITS;

const LENGTH_BASE = [
  3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131,
  163, 195, 227, 258,
];
const LENGTH_EXTRA = [
  0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0,
];
const DIST_BASE = [
  1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049,
  3073, 4097, 6145, 8193, 12289, 16385, 24577,
];
const DIST_EXTRA = [
  0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13,
];

const reverse = (code: number, length: number): number => {
  let out = 0;
  for (let i = 0; i < length; i++) out |= ((code >> i) & 1) << (length - 1 - i);
  return out;
};

/** Fixed literal/length codes (§3.2.6), bit-reversed for LSB-first output. */
const LIT_CODE = new Uint16Array(288);
const LIT_LENGTH = new Uint8Array(288);
for (let v = 0; v < 288; v++) {
  const [code, length] =
    v < 144
      ? [0x30 + v, 8]
      : v < 256
        ? [0x190 + v - 144, 9]
        : v < 280
          ? [v - 256, 7]
          : [0xc0 + v - 280, 8];
  LIT_CODE[v] = reverse(code, length);
  LIT_LENGTH[v] = length;
}
const DIST_CODE = Uint8Array.from({ length: 30 }, (_, v) => reverse(v, 5));

/** Length symbol index (0 to 28) for every match length. */
const LENGTH_SYMBOL = new Uint8Array(MAX_MATCH + 1);
for (let s = 0; s < 29; s++) {
  const end = s === 28 ? MAX_MATCH : (LENGTH_BASE[s + 1] ?? 0) - 1;
  for (let l = LENGTH_BASE[s] ?? 0; l <= end; l++) LENGTH_SYMBOL[l] = s;
}
LENGTH_SYMBOL[MAX_MATCH] = 28;

function distSymbol(distance: number): number {
  let s = 0;
  while (s < 29 && (DIST_BASE[s + 1] ?? Number.POSITIVE_INFINITY) <= distance) s++;
  return s;
}

class BitWriter {
  out: Uint8Array;
  at = 0;
  bits = 0;
  count = 0;
  constructor(capacity: number) {
    this.out = new Uint8Array(Math.max(1024, capacity));
  }
  write(value: number, length: number): void {
    this.bits |= value << this.count;
    this.count += length;
    while (this.count >= 8) {
      if (this.at === this.out.length) {
        const grown = new Uint8Array(this.out.length * 2);
        grown.set(this.out);
        this.out = grown;
      }
      this.out[this.at++] = this.bits & 0xff;
      this.bits >>>= 8;
      this.count -= 8;
    }
  }
  finish(): Uint8Array {
    if (this.count > 0) this.write(0, 8 - this.count);
    return this.out.subarray(0, this.at);
  }
}

/** Raw deflate data (no zlib header) of `data`. */
export function deflateRaw(data: Uint8Array): Uint8Array {
  const writer = new BitWriter(data.length >> 3);
  writer.write(1, 1); // BFINAL: one block
  writer.write(1, 2); // BTYPE 01: fixed Huffman codes
  const head = new Int32Array(HASH_SIZE).fill(-1);
  const prev = new Int32Array(WINDOW);
  const hash = (i: number) =>
    ((((data[i] ?? 0) << 10) ^ ((data[i + 1] ?? 0) << 5) ^ (data[i + 2] ?? 0)) * 2654435761) >>>
    (32 - HASH_BITS);
  const insert = (i: number) => {
    const h = hash(i);
    prev[i & (WINDOW - 1)] = head[h] ?? -1;
    head[h] = i;
  };
  const literal = (value: number) => writer.write(LIT_CODE[value] ?? 0, LIT_LENGTH[value] ?? 0);

  const end = data.length;
  let i = 0;
  while (i < end) {
    let bestLength = 0;
    let bestDistance = 0;
    if (i + MIN_MATCH <= end) {
      const limit = Math.min(MAX_MATCH, end - i);
      let candidate = head[hash(i)] ?? -1;
      for (let chain = 0; candidate >= 0 && chain < MAX_CHAIN; chain++) {
        const distance = i - candidate;
        if (distance > WINDOW) break;
        if (data[candidate + bestLength] === data[i + bestLength]) {
          let length = 0;
          while (length < limit && data[candidate + length] === data[i + length]) length++;
          if (length > bestLength) {
            bestLength = length;
            bestDistance = distance;
            if (length === limit) break;
          }
        }
        const next = prev[candidate & (WINDOW - 1)] ?? -1;
        if (next >= candidate) break;
        candidate = next;
      }
    }
    if (bestLength >= MIN_MATCH) {
      const ls = LENGTH_SYMBOL[bestLength] ?? 0;
      literal(257 + ls);
      writer.write(bestLength - (LENGTH_BASE[ls] ?? 0), LENGTH_EXTRA[ls] ?? 0);
      const ds = distSymbol(bestDistance);
      writer.write(DIST_CODE[ds] ?? 0, 5);
      writer.write(bestDistance - (DIST_BASE[ds] ?? 0), DIST_EXTRA[ds] ?? 0);
      const stop = Math.min(i + bestLength, end - MIN_MATCH + 1);
      const hashed = Math.min(stop, i + MAX_INSERT);
      for (let j = i; j < hashed; j++) insert(j);
      // The last positions of a long match are hashed too, so the next match can start there.
      for (let j = Math.max(hashed, stop - 2); j < stop; j++) insert(j);
      i += bestLength;
    } else {
      if (i + MIN_MATCH <= end) insert(i);
      literal(data[i] ?? 0);
      i++;
    }
  }
  literal(256);
  return writer.finish();
}

function adler32(bytes: Uint8Array): number {
  let a = 1;
  let b = 0;
  // 5552 is the largest block for which b cannot overflow 32 bits before the modulo.
  for (let start = 0; start < bytes.length; start += 5552) {
    const stop = Math.min(start + 5552, bytes.length);
    for (let i = start; i < stop; i++) {
      a += bytes[i] ?? 0;
      b += a;
    }
    a %= 65521;
    b %= 65521;
  }
  return ((b << 16) | a) >>> 0;
}

/** A zlib stream (RFC 1950) of `data`: header, deflate data, Adler-32. */
export function zlib(data: Uint8Array): Uint8Array {
  const body = deflateRaw(data);
  const out = new Uint8Array(body.length + 6);
  out[0] = 0x78;
  out[1] = 0x01;
  out.set(body, 2);
  const check = adler32(data);
  out[body.length + 2] = check >>> 24;
  out[body.length + 3] = (check >>> 16) & 0xff;
  out[body.length + 4] = (check >>> 8) & 0xff;
  out[body.length + 5] = check & 0xff;
  return out;
}
