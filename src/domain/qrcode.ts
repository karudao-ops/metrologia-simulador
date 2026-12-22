/**
 * Lightweight, zero-dependency ISO/IEC 18004 QR Code generator (Byte mode, Error Correction M,
 * Versions 1–6 — up to 106 UTF-8 bytes) for native SVG rendering in printable certificates.
 */

// Version 1..6 capacities for EC level M (in data codewords) and EC codewords per block
interface QrVersionSpec {
  version: number;
  size: number;
  dataCodewords: number;
  ecPerBlock: number;
  blocks: number;
  alignmentCenters: number[];
}

const QR_VERSIONS_M: readonly QrVersionSpec[] = [
  { version: 1, size: 21, dataCodewords: 16, ecPerBlock: 10, blocks: 1, alignmentCenters: [] },
  { version: 2, size: 25, dataCodewords: 28, ecPerBlock: 16, blocks: 1, alignmentCenters: [6, 18] },
  { version: 3, size: 29, dataCodewords: 44, ecPerBlock: 26, blocks: 1, alignmentCenters: [6, 22] },
  { version: 4, size: 33, dataCodewords: 64, ecPerBlock: 18, blocks: 2, alignmentCenters: [6, 26] },
  { version: 5, size: 37, dataCodewords: 86, ecPerBlock: 24, blocks: 2, alignmentCenters: [6, 30] },
  { version: 6, size: 41, dataCodewords: 108, ecPerBlock: 16, blocks: 4, alignmentCenters: [6, 34] },
];

// GF(256) with primitive polynomial 0x11d (x^8 + x^4 + x^3 + x^2 + 1)
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree: number): Uint8Array {
  let poly: Uint8Array<ArrayBufferLike> = new Uint8Array([1]);
  for (let i = 0; i < degree; i += 1) {
    const next = new Uint8Array(poly.length + 1);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsComputeEc(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = rsGeneratorPoly(ecCount);
  const rem = new Uint8Array(ecCount);
  for (let i = 0; i < data.length; i += 1) {
    const factor = data[i] ^ rem[0];
    rem.copyWithin(0, 1);
    rem[ecCount - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < ecCount; j += 1) {
        rem[j] ^= gfMul(gen[j + 1], factor);
      }
    }
  }
  return rem;
}

function encodeUtf8Bytes(text: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text);
  }
  const bytes: number[] = [];
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i);
    if (c < 0x80) {
      bytes.push(c);
    } else if (c < 0x800) {
      bytes.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
    } else {
      bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
  }
  return new Uint8Array(bytes);
}

function encodeDataCodewords(bytes: Uint8Array, spec: QrVersionSpec): Uint8Array {
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i -= 1) {
      bits.push((val >>> i) & 1);
    }
  };

  // Mode indicator: Byte = 0100 (4 bits)
  pushBits(0b0100, 4);
  // Character count indicator (8 bits for versions 1–9)
  pushBits(bytes.length, 8);
  for (let i = 0; i < bytes.length; i += 1) {
    pushBits(bytes[i], 8);
  }

  const maxBits = spec.dataCodewords * 8;
  // Terminator (up to 4 zero bits)
  const termLen = Math.min(4, maxBits - bits.length);
  for (let i = 0; i < termLen; i += 1) bits.push(0);
  // Pad to byte boundary
  while (bits.length % 8 !== 0) bits.push(0);

  const out = new Uint8Array(spec.dataCodewords);
  const byteCount = bits.length / 8;
  for (let i = 0; i < byteCount; i += 1) {
    let b = 0;
    for (let j = 0; j < 8; j += 1) {
      b = (b << 1) | bits[i * 8 + j];
    }
    out[i] = b;
  }

  // Pad codewords alternating 0xEC, 0x11
  let padToggle = true;
  for (let i = byteCount; i < spec.dataCodewords; i += 1) {
    out[i] = padToggle ? 0xec : 0x11;
    padToggle = !padToggle;
  }
  return out;
}

function buildFinalCodewords(data: Uint8Array, spec: QrVersionSpec): Uint8Array {
  const blockDataLen = Math.floor(spec.dataCodewords / spec.blocks);
  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];

  for (let b = 0; b < spec.blocks; b += 1) {
    const slice = data.subarray(b * blockDataLen, (b + 1) * blockDataLen);
    dataBlocks.push(slice);
    ecBlocks.push(rsComputeEc(slice, spec.ecPerBlock));
  }

  const result: number[] = [];
  for (let i = 0; i < blockDataLen; i += 1) {
    for (let b = 0; b < spec.blocks; b += 1) {
      result.push(dataBlocks[b][i]);
    }
  }
  for (let i = 0; i < spec.ecPerBlock; i += 1) {
    for (let b = 0; b < spec.blocks; b += 1) {
      result.push(ecBlocks[b][i]);
    }
  }
  return new Uint8Array(result);
}

// Precomputed 15-bit format strings for EC Level M (00) and masks 0..7 (BCH + XOR 0x5412)
const FORMAT_BITS_M: readonly number[] = [
  0x5412, 0x5125, 0x5e7c, 0x5b4b, 0x45f9, 0x40ce, 0x4f97, 0x4aa0,
];

function applyMaskPredicate(mask: number, r: number, c: number): boolean {
  switch (mask) {
    case 0:
      return (r + c) % 2 === 0;
    case 1:
      return r % 2 === 0;
    case 2:
      return c % 3 === 0;
    case 3:
      return (r + c) % 3 === 0;
    case 4:
      return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5:
      return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6:
      return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    default:
      return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
  }
}

function drawFormatBits(grid: number[][], mask: number): void {
  const n = grid.length;
  const bits = FORMAT_BITS_M[mask];
  const getBit = (i: number) => ((bits >>> i) & 1);

  for (let i = 0; i <= 5; i += 1) grid[8][i] = getBit(14 - i);
  grid[8][7] = getBit(8);
  grid[8][8] = getBit(7);
  grid[7][8] = getBit(6);
  for (let i = 9; i <= 14; i += 1) grid[14 - i][8] = getBit(14 - i);

  for (let i = 0; i <= 7; i += 1) grid[8][n - 1 - i] = getBit(i);
  for (let i = 8; i <= 14; i += 1) grid[n - 15 + i][8] = getBit(i);
  grid[n - 8][8] = 1; // Dark module
}

function computePenalty(grid: number[][]): number {
  const n = grid.length;
  let score = 0;

  // Rule 1: adjacent runs >= 5
  for (let r = 0; r < n; r += 1) {
    let runColor = grid[r][0];
    let runLen = 1;
    for (let c = 1; c < n; c += 1) {
      if (grid[r][c] === runColor) {
        runLen += 1;
      } else {
        if (runLen >= 5) score += 3 + (runLen - 5);
        runColor = grid[r][c];
        runLen = 1;
      }
    }
    if (runLen >= 5) score += 3 + (runLen - 5);
  }
  for (let c = 0; c < n; c += 1) {
    let runColor = grid[0][c];
    let runLen = 1;
    for (let r = 1; r < n; r += 1) {
      if (grid[r][c] === runColor) {
        runLen += 1;
      } else {
        if (runLen >= 5) score += 3 + (runLen - 5);
        runColor = grid[r][c];
        runLen = 1;
      }
    }
    if (runLen >= 5) score += 3 + (runLen - 5);
  }

  // Rule 2: 2x2 blocks
  for (let r = 0; r < n - 1; r += 1) {
    for (let c = 0; c < n - 1; c += 1) {
      const v = grid[r][c];
      if (v === grid[r][c + 1] && v === grid[r + 1][c] && v === grid[r + 1][c + 1]) {
        score += 3;
      }
    }
  }

  // Rule 4: dark/light balance
  let dark = 0;
  for (let r = 0; r < n; r += 1) {
    for (let c = 0; c < n; c += 1) {
      if (grid[r][c] === 1) dark += 1;
    }
  }
  const percent = (dark * 100) / (n * n);
  score += Math.floor(Math.abs(percent - 50) / 5) * 10;

  return score;
}

/**
 * Generate a scannable QR Code boolean matrix (`true` = dark module) for the given text.
 */
export function generateQrMatrix(text: string): boolean[][] {
  const bytes = encodeUtf8Bytes(text);
  // Overhead: 4-bit mode + 8-bit length = 2 bytes
  const neededBytes = bytes.length + 2;
  const spec =
    QR_VERSIONS_M.find((v) => v.dataCodewords >= neededBytes) ??
    QR_VERSIONS_M[QR_VERSIONS_M.length - 1];

  const truncatedBytes =
    bytes.length + 2 > spec.dataCodewords
      ? bytes.subarray(0, spec.dataCodewords - 2)
      : bytes;

  const dataCw = encodeDataCodewords(truncatedBytes, spec);
  const fullCw = buildFinalCodewords(dataCw, spec);

  const n = spec.size;
  const grid: number[][] = Array.from({ length: n }, () => Array<number>(n).fill(0));
  const reserved: boolean[][] = Array.from({ length: n }, () => Array<boolean>(n).fill(false));

  const setFunction = (r: number, c: number, val: number) => {
    if (r < 0 || r >= n || c < 0 || c >= n) return;
    grid[r][c] = val;
    reserved[r][c] = true;
  };

  // Finder patterns + separators
  const drawFinder = (top: number, left: number) => {
    for (let dr = -1; dr <= 7; dr += 1) {
      for (let dc = -1; dc <= 7; dc += 1) {
        const r = top + dr;
        const c = left + dc;
        if (r < 0 || r >= n || c < 0 || c >= n) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const isBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const isCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setFunction(r, c, inOuter && (isBorder || isCenter) ? 1 : 0);
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, n - 7);
  drawFinder(n - 7, 0);

  // Alignment patterns
  const centers = spec.alignmentCenters;
  for (const cr of centers) {
    for (const cc of centers) {
      const overlapsFinder =
        (cr <= 8 && cc <= 8) ||
        (cr <= 8 && cc >= n - 9) ||
        (cr >= n - 9 && cc <= 8);
      if (overlapsFinder) continue;
      for (let dr = -2; dr <= 2; dr += 1) {
        for (let dc = -2; dc <= 2; dc += 1) {
          const isDark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
          setFunction(cr + dr, cc + dc, isDark ? 1 : 0);
        }
      }
    }
  }

  // Timing patterns
  for (let i = 8; i < n - 8; i += 1) {
    if (!reserved[6][i]) setFunction(6, i, i % 2 === 0 ? 1 : 0);
    if (!reserved[i][6]) setFunction(i, 6, i % 2 === 0 ? 1 : 0);
  }

  // Reserve format info areas
  for (let i = 0; i <= 8; i += 1) {
    if (!reserved[8][i]) setFunction(8, i, 0);
    if (!reserved[i][8]) setFunction(i, 8, 0);
  }
  for (let i = 0; i < 8; i += 1) {
    if (!reserved[8][n - 1 - i]) setFunction(8, n - 1 - i, 0);
    if (!reserved[n - 1 - i][8]) setFunction(n - 1 - i, 8, 0);
  }
  setFunction(n - 8, 8, 1);

  // Place data bits in zigzag columns right-to-left
  const totalBits = fullCw.length * 8;
  let bitIdx = 0;
  let upward = true;
  for (let col = n - 1; col >= 1; col -= 2) {
    if (col === 6) col -= 1; // Skip vertical timing column
    for (let step = 0; step < n; step += 1) {
      const r = upward ? n - 1 - step : step;
      for (let offset = 0; offset < 2; offset += 1) {
        const c = col - offset;
        if (reserved[r][c]) continue;
        let bit = 0;
        if (bitIdx < totalBits) {
          bit = (fullCw[bitIdx >> 3] >>> (7 - (bitIdx & 7))) & 1;
          bitIdx += 1;
        }
        grid[r][c] = bit;
      }
    }
    upward = !upward;
  }

  // Evaluate all 8 masks and select the lowest penalty
  let bestMask = 0;
  let bestPenalty = Number.POSITIVE_INFINITY;
  let bestGrid: number[][] = grid;

  for (let mask = 0; mask < 8; mask += 1) {
    const candidate = grid.map((row, r) =>
      row.map((val, c) => (!reserved[r][c] && applyMaskPredicate(mask, r, c) ? val ^ 1 : val))
    );
    drawFormatBits(candidate, mask);
    const penalty = computePenalty(candidate);
    if (penalty < bestPenalty) {
      bestPenalty = penalty;
      bestMask = mask;
      bestGrid = candidate;
    }
  }

  void bestMask;
  return bestGrid.map((row) => row.map((v) => v === 1));
}

/**
 * Convert a QR boolean matrix into a compact SVG `<path d="...">` string (1 unit per module).
 */
export function qrMatrixToSvgPath(matrix: readonly (readonly boolean[])[], quietZone = 2): string {
  const parts: string[] = [];
  for (let r = 0; r < matrix.length; r += 1) {
    const row = matrix[r];
    for (let c = 0; c < row.length; c += 1) {
      if (row[c]) {
        parts.push(`M${c + quietZone},${r + quietZone}h1v1h-1z`);
      }
    }
  }
  return parts.join('');
}
