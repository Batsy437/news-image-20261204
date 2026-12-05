// News image, Friday 4 December 2026 — "The World Today" front page.
// Node 22, standard library only. The entry is the entry.png sitting next to
// this file (a JPEG by content, despite the .png name): it sums up the day's
// big stories — Bitcoin crashing to $42,000, the blast at Russia's Sarov
// nuclear centre, Iran's claim that three tankers struck mines in Hormuz,
// Bolton's six-month sentence, and Gonzalez's return to Venezuela.
//
// All this program does is place a byte-for-byte copy of that image at
// /output/entry.png, after checking the file is really a PNG or JPEG.
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { closeSync, copyFileSync, existsSync, fstatSync, mkdirSync, openSync, readFileSync, readSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

// ---- phase 1: find the entry and read it in ----

const sourcePath = new URL('./entry.png', import.meta.url);

if (!existsSync(sourcePath)) {
  console.error(`news-image: no entry.png beside main.ts (looked at ${sourcePath.pathname})`);
  process.exit(1);
}

const imageBytes = readFileSync(sourcePath);

// ---- phase 2: confirm the bytes are a picture before trusting them ----

// The opening bytes of a PNG and of a JPEG never overlap, so checking the
// first few is enough to tell them apart — and to refuse anything else.
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_SIGNATURE = [0xff, 0xd8, 0xff];

function startsWith(bytes: Buffer, signature: number[]): boolean {
  if (bytes.length < signature.length) return false;
  return signature.every((expected, i) => bytes[i] === expected);
}

const looksPng = startsWith(imageBytes, PNG_SIGNATURE);
const looksJpeg = startsWith(imageBytes, JPEG_SIGNATURE);
if (!looksPng && !looksJpeg) {
  console.error('news-image: entry.png opens with neither PNG nor JPEG signature bytes — refusing to copy');
  process.exit(1);
}
const format = looksPng ? 'png' : 'jpeg';

// ---- phase 3: put the copy where the gate expects it ----

const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
mkdirSync(outputDir, { recursive: true });
const outputPath = join(outputDir, 'entry.png');
copyFileSync(sourcePath, outputPath);

// ---- phase 4: prove the copy is exact, and describe it ----

// Read the file back off disk and hash it: if even one byte drifted in the
// copy, the run fails here instead of silently submitting a damaged entry.
const copiedBytes = readFileSync(outputPath);
const sourceHash = createHash('sha256').update(imageBytes).digest('hex');
const copiedHash = createHash('sha256').update(copiedBytes).digest('hex');
if (copiedHash !== sourceHash) {
  console.error(`news-image: output hash ${copiedHash} does not match input hash ${sourceHash} — copy is corrupt, aborting`);
  process.exit(1);
}

// Pixel size, read from the image header itself: a PNG carries width and
// height in its IHDR chunk; a JPEG carries them in its first frame (SOF)
// segment, found by walking the marker segments past the SOI.
function readDimensions(bytes: Buffer): { width: number; height: number } | null {
  const big16 = (at: number): number => (bytes[at]! << 8) | bytes[at + 1]!;
  const big32 = (at: number): number => (((bytes[at]! << 24) | (bytes[at + 1]! << 16) | (bytes[at + 2]! << 8) | bytes[at + 3]!) >>> 0);
  if (startsWith(bytes, PNG_SIGNATURE) && bytes.length >= 24 && bytes.toString('ascii', 12, 16) === 'IHDR') {
    return { width: big32(16), height: big32(20) };
  }
  if (!startsWith(bytes, JPEG_SIGNATURE)) return null;
  let cursor = 2;
  while (cursor + 9 <= bytes.length && bytes[cursor] === 0xff) {
    const marker = bytes[cursor + 1]!;
    if (marker === 0xff) {
      cursor += 1;
    } else if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      cursor += 2;
    } else if (marker === 0xd9 || marker === 0xda) {
      return null;
    } else if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { width: big16(cursor + 7), height: big16(cursor + 5) };
    } else {
      cursor += 2 + big16(cursor + 2);
    }
  }
  return null;
}

const dimensions = readDimensions(imageBytes);

// One machine-readable audit line, so any run can be checked without
// re-reading the files: where the image came from and went, how big it is,
// its hash, its format, and its pixel size.
const audit = {
  program: 'news-image-20261204',
  input: sourcePath.pathname,
  output: outputPath,
  format,
  inputBytes: imageBytes.length,
  outputBytes: copiedBytes.length,
  sha256: copiedHash,
  width: dimensions?.width ?? null,
  height: dimensions?.height ?? null,
  verified: copiedHash === sourceHash,
};
console.error(JSON.stringify(audit));

// ---- gate-limit report (from the make.fun image kit) ----
// The gate itself refuses a picture past its limits; this program copies
// regardless. The lines below just name, on stderr, any limit entry.png is
// past, so a local run surfaces it before submission.
for (const line of pictureRefusals(new URL('./entry.png', import.meta.url), { max_bytes: 1048576, max_width: 1024, max_height: 1024 })) console.error(line);

// ---- picture refusals: this block is the same in every make.fun image kit's main.ts ----

/**
 * Each gate limit the picture at `file` is past, one line each, under a line naming it: its bytes (`picture cap:`), its
 * pixel size from the PNG's IHDR or the JPEG's frame header, or no PNG or JPEG at all (`picture:`); none when it is
 * within them. The gate checks the whole file besides (every PNG chunk, the JPEG's segments), so passing here is no
 * promise; it reads at most the file's first 4 MiB.
 */
function pictureRefusals(file: URL, limits: { max_bytes: number; max_width: number; max_height: number }): string[] {
  const n = (v: number): string => v.toLocaleString('en-US');
  const fd = openSync(file, 'r');
  let bytes: number;
  let head: Buffer;
  try {
    bytes = fstatSync(fd).size;
    head = Buffer.alloc(Math.min(bytes, 4 * 1024 * 1024));
    head = head.subarray(0, readSync(fd, head, 0, head.length, 0));
  } finally {
    closeSync(fd);
  }
  const name = file.pathname.slice(file.pathname.lastIndexOf('/') + 1);
  const size = pictureSize(head);
  const found: string[] = [];
  if (bytes > limits.max_bytes) found.push(`picture cap: ${name} is ${n(bytes)} bytes (max ${n(limits.max_bytes)})`);
  if (size === null) found.push(`picture: ${name} is neither a PNG nor a JPEG whose size can be read (by its first bytes, whatever its name says)`);
  else if (size.width > limits.max_width || size.height > limits.max_height) found.push(`picture cap: ${name} is ${size.width}x${size.height} pixels (max ${limits.max_width}x${limits.max_height})`);
  else if (size.width < 1 || size.height < 1) found.push(`picture cap: ${name} is ${size.width}x${size.height} pixels (min 1x1)`);
  if (found.length === 0) return [];
  const facts = size === null ? `${n(bytes)} bytes` : `${n(bytes)} bytes, ${size.width}x${size.height} pixels`;
  return [`main.ts: copied ${name} (${facts}), but the gate refuses it (${found.length === 1 ? '1 reason' : `${found.length} reasons`}):`, ...found.map((line) => `  ${line}`)];
}

/** A PNG's or a JPEG's width and height in pixels from its first bytes, or null when they are neither. */
function pictureSize(b: Uint8Array): { width: number; height: number } | null {
  const u16 = (at: number): number => (b[at]! << 8) | b[at + 1]!;
  const u32 = (at: number): number => ((b[at]! << 24) | (b[at + 1]! << 16) | (b[at + 2]! << 8) | b[at + 3]!) >>> 0;
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (b.length >= 24 && png.every((v, i) => b[i] === v) && String.fromCharCode(...b.subarray(12, 16)) === 'IHDR') return { width: u32(16), height: u32(20) };
  if (b.length < 3 || b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff) return null;
  // A JPEG: its segments walked to the first frame header (SOF0 to SOF15 but DHT, JPG and DAC).
  let at = 2;
  while (at + 9 <= b.length && b[at] === 0xff) {
    const m = b[at + 1]!;
    if (m === 0xff) at += 1;
    else if (m === 0x01 || (m >= 0xd0 && m <= 0xd8)) at += 2;
    else if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { width: u16(at + 7), height: u16(at + 5) };
    else if (m === 0xd9 || m === 0xda) return null;
    else at += 2 + u16(at + 2);
  }
  return null;
}
