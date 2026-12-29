import React, { useMemo } from 'react';
import Svg, { Rect } from 'react-native-svg';

export interface QrCodeSvgProps {
  value: string;
  size?: number;
  fgColor?: string;
  bgColor?: string;
  quietZone?: number;
}

interface VersionSpec {
  version: number;
  size: number;
  totalCodewords: number;
  ecPerBlock: number;
  blocks: number;
  dataPerBlock: number;
  alignmentCenters: number[];
}

// ISO/IEC 18004 Error Correction Level M specs for Versions 1..6 (uniform blocks)
const VERSION_SPECS: VersionSpec[] = [
  { version: 1, size: 21, totalCodewords: 26, ecPerBlock: 10, blocks: 1, dataPerBlock: 16, alignmentCenters: [] },
  { version: 2, size: 25, totalCodewords: 44, ecPerBlock: 16, blocks: 1, dataPerBlock: 28, alignmentCenters: [6, 18] },
  { version: 3, size: 29, totalCodewords: 70, ecPerBlock: 26, blocks: 1, dataPerBlock: 44, alignmentCenters: [6, 22] },
  { version: 4, size: 33, totalCodewords: 100, ecPerBlock: 18, blocks: 2, dataPerBlock: 32, alignmentCenters: [6, 26] },
  { version: 5, size: 37, totalCodewords: 134, ecPerBlock: 24, blocks: 2, dataPerBlock: 43, alignmentCenters: [6, 30] },
  { version: 6, size: 41, totalCodewords: 172, ecPerBlock: 16, blocks: 4, dataPerBlock: 27, alignmentCenters: [6, 22, 38] },
];

// GF(256) with primitive polynomial x^8 + x^4 + x^3 + x^2 + 1 (0x11d)
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);

(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function getRsGenerator(degree: number): Uint8Array {
  let poly: Uint8Array = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function computeRsEcc(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = getRsGenerator(ecCount);
  const res = new Uint8Array(ecCount);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ res[0];
    res.copyWithin(0, 1);
    res[ecCount - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < ecCount; j++) {
        res[j] ^= gfMul(gen[j + 1], factor);
      }
    }
  }
  return res;
}

function encodeUtf8Bytes(str: string): number[] {
  const bytes: number[] = [];
  for (let i = 0; i < str.length; i++) {
    let code = str.charCodeAt(i);
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length) {
      const next = str.charCodeAt(++i);
      code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f)
      );
    } else {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    }
  }
  return bytes;
}

function computeFormatBits(maskPattern: number): number {
  // EC Level M = 0b00
  const data = maskPattern & 0x07;
  let rem = data << 10;
  const poly = 0x537;
  for (let bit = 14; bit >= 10; bit--) {
    if ((rem >> bit) & 1) {
      rem ^= poly << (bit - 10);
    }
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function maskBit(pattern: number, r: number, c: number): boolean {
  switch (pattern) {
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
    case 7:
      return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    default:
      return false;
  }
}

function evaluatePenalty(grid: number[][]): number {
  const n = grid.length;
  let penalty = 0;

  // Rule 1: 5+ consecutive same-color modules in row/col
  for (let r = 0; r < n; r++) {
    let runColor = grid[r][0];
    let runLen = 1;
    for (let c = 1; c < n; c++) {
      if (grid[r][c] === runColor) {
        runLen++;
      } else {
        if (runLen >= 5) penalty += 3 + (runLen - 5);
        runColor = grid[r][c];
        runLen = 1;
      }
    }
    if (runLen >= 5) penalty += 3 + (runLen - 5);
  }
  for (let c = 0; c < n; c++) {
    let runColor = grid[0][c];
    let runLen = 1;
    for (let r = 1; r < n; r++) {
      if (grid[r][c] === runColor) {
        runLen++;
      } else {
        if (runLen >= 5) penalty += 3 + (runLen - 5);
        runColor = grid[r][c];
        runLen = 1;
      }
    }
    if (runLen >= 5) penalty += 3 + (runLen - 5);
  }

  // Rule 2: 2x2 blocks of same color
  for (let r = 0; r < n - 1; r++) {
    for (let c = 0; c < n - 1; c++) {
      const v = grid[r][c];
      if (grid[r][c + 1] === v && grid[r + 1][c] === v && grid[r + 1][c + 1] === v) {
        penalty += 3;
      }
    }
  }

  // Rule 4: Dark module balance around 50%
  let dark = 0;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (grid[r][c] === 1) dark++;
    }
  }
  const percent = (dark * 100) / (n * n);
  const k = Math.floor(Math.abs(percent - 50) / 5);
  penalty += k * 10;

  return penalty;
}

export function generateQrMatrix(text: string): number[][] {
  let bytes = encodeUtf8Bytes(text || 'NUTRIFLEX');
  const maxCapacity = VERSION_SPECS[VERSION_SPECS.length - 1].dataPerBlock * VERSION_SPECS[VERSION_SPECS.length - 1].blocks - 2;
  if (bytes.length > maxCapacity) {
    bytes = bytes.slice(0, maxCapacity);
  }

  // Select smallest version that fits Byte mode header (4 + 8 = 12 bits) + bytes
  const spec =
    VERSION_SPECS.find((v) => v.blocks * v.dataPerBlock * 8 >= 12 + bytes.length * 8) ||
    VERSION_SPECS[VERSION_SPECS.length - 1];

  const totalDataCodewords = spec.blocks * spec.dataPerBlock;
  const bits: number[] = [];
  const pushBits = (val: number, count: number) => {
    for (let i = count - 1; i >= 0; i--) {
      bits.push((val >> i) & 1);
    }
  };

  // Byte mode indicator (0100) + 8-bit length (for V1..V9)
  pushBits(0b0100, 4);
  pushBits(bytes.length, 8);
  for (const b of bytes) {
    pushBits(b, 8);
  }

  const maxBits = totalDataCodewords * 8;
  const terminatorLen = Math.min(4, maxBits - bits.length);
  pushBits(0, terminatorLen);
  while (bits.length % 8 !== 0) {
    bits.push(0);
  }

  const dataBytes = new Uint8Array(totalDataCodewords);
  for (let i = 0; i < bits.length / 8; i++) {
    let byte = 0;
    for (let b = 0; b < 8; b++) {
      byte = (byte << 1) | bits[i * 8 + b];
    }
    dataBytes[i] = byte;
  }

  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  for (let i = bits.length / 8; i < totalDataCodewords; i++) {
    dataBytes[i] = padBytes[padIdx % 2];
    padIdx++;
  }

  // Split into blocks and interleave data + EC codewords
  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  for (let b = 0; b < spec.blocks; b++) {
    const start = b * spec.dataPerBlock;
    const slice = dataBytes.slice(start, start + spec.dataPerBlock);
    dataBlocks.push(slice);
    ecBlocks.push(computeRsEcc(slice, spec.ecPerBlock));
  }

  const codewords: number[] = [];
  for (let i = 0; i < spec.dataPerBlock; i++) {
    for (let b = 0; b < spec.blocks; b++) {
      codewords.push(dataBlocks[b][i]);
    }
  }
  for (let i = 0; i < spec.ecPerBlock; i++) {
    for (let b = 0; b < spec.blocks; b++) {
      codewords.push(ecBlocks[b][i]);
    }
  }

  // Build base module grid & function mask
  const n = spec.size;
  const baseGrid: number[][] = Array.from({ length: n }, () => Array(n).fill(0));
  const isFunction: boolean[][] = Array.from({ length: n }, () => Array(n).fill(false));

  const setFunctionModule = (r: number, c: number, dark: boolean) => {
    baseGrid[r][c] = dark ? 1 : 0;
    isFunction[r][c] = true;
  };

  const drawFinder = (topR: number, leftC: number) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = topR + dr;
        const c = leftC + dc;
        if (r < 0 || r >= n || c < 0 || c >= n) continue;
        const isBorder = dr === -1 || dr === 7 || dc === -1 || dc === 7;
        const isRing = !isBorder && (dr === 0 || dr === 6 || dc === 0 || dc === 6);
        const isCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setFunctionModule(r, c, isRing || isCenter);
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, n - 7);
  drawFinder(n - 7, 0);

  // Timing patterns
  for (let i = 8; i < n - 8; i++) {
    setFunctionModule(6, i, i % 2 === 0);
    setFunctionModule(i, 6, i % 2 === 0);
  }

  // Alignment patterns
  const centers = spec.alignmentCenters;
  for (const rCenter of centers) {
    for (const cCenter of centers) {
      if (
        (rCenter <= 8 && cCenter <= 8) ||
        (rCenter <= 8 && cCenter >= n - 9) ||
        (rCenter >= n - 9 && cCenter <= 8)
      ) {
        continue;
      }
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
          setFunctionModule(rCenter + dr, cCenter + dc, dark);
        }
      }
    }
  }

  // Reserve format info cells + dark module
  setFunctionModule(n - 8, 8, true);
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) {
      isFunction[8][i] = true;
      isFunction[i][8] = true;
    }
  }
  for (let i = 0; i < 8; i++) {
    isFunction[8][n - 1 - i] = true;
    if (i < 7) {
      isFunction[n - 1 - i][8] = true;
    }
  }

  // Place data bits in zig-zag upward/downward columns
  const bitStream: number[] = [];
  for (const cw of codewords) {
    for (let b = 7; b >= 0; b--) {
      bitStream.push((cw >> b) & 1);
    }
  }

  let bitIdx = 0;
  let upward = true;
  for (let rightCol = n - 1; rightCol >= 1; rightCol -= 2) {
    if (rightCol === 6) rightCol = 5;
    for (let step = 0; step < n; step++) {
      const r = upward ? n - 1 - step : step;
      for (let offset = 0; offset < 2; offset++) {
        const c = rightCol - offset;
        if (!isFunction[r][c]) {
          baseGrid[r][c] = bitIdx < bitStream.length ? bitStream[bitIdx] : 0;
          bitIdx++;
        }
      }
    }
    upward = !upward;
  }

  // Try all 8 masks and pick lowest penalty
  let bestGrid = baseGrid;
  let bestPenalty = Number.POSITIVE_INFINITY;

  for (let pattern = 0; pattern < 8; pattern++) {
    const candidate = baseGrid.map((row, r) =>
      row.map((val, c) => {
        if (isFunction[r][c]) return val;
        return maskBit(pattern, r, c) ? val ^ 1 : val;
      })
    );

    // Write format info bits (bit 14 = MSB at (8,0)/(n-1,8), bit 0 = LSB at (0,8)/(8,n-1))
    const fmt = computeFormatBits(pattern);
    for (let i = 0; i < 6; i++) {
      candidate[8][i] = (fmt >> (14 - i)) & 1;
      candidate[n - 1 - i][8] = (fmt >> (14 - i)) & 1;
    }
    candidate[8][7] = (fmt >> 8) & 1;
    candidate[n - 7][8] = (fmt >> 8) & 1;
    candidate[8][8] = (fmt >> 7) & 1;
    candidate[8][n - 8] = (fmt >> 7) & 1;
    candidate[7][8] = (fmt >> 6) & 1;
    candidate[8][n - 7] = (fmt >> 6) & 1;
    for (let i = 0; i < 6; i++) {
      candidate[5 - i][8] = (fmt >> (5 - i)) & 1;
      candidate[8][n - 6 + i] = (fmt >> (5 - i)) & 1;
    }

    const penalty = evaluatePenalty(candidate);
    if (penalty < bestPenalty) {
      bestPenalty = penalty;
      bestGrid = candidate;
    }
  }

  return bestGrid;
}

export const QrCodeSvg: React.FC<QrCodeSvgProps> = React.memo(({
  value,
  size = 136,
  fgColor = '#2F7D16',
  bgColor = '#FFFFFF',
  quietZone = 2,
}) => {
  const { totalModules, runs } = useMemo(() => {
    const matrix = generateQrMatrix(value);
    const dim = matrix.length;
    const total = dim + quietZone * 2;
    const rectRuns: Array<{ x: number; y: number; w: number }> = [];

    for (let r = 0; r < dim; r++) {
      let runStart = -1;
      for (let c = 0; c <= dim; c++) {
        const isDark = c < dim && matrix[r][c] === 1;
        if (isDark && runStart === -1) {
          runStart = c;
        } else if (!isDark && runStart !== -1) {
          rectRuns.push({
            x: runStart + quietZone,
            y: r + quietZone,
            w: c - runStart,
          });
          runStart = -1;
        }
      }
    }

    return { totalModules: total, runs: rectRuns };
  }, [value, quietZone]);

  return (
    <Svg accessible accessibilityRole="image" accessibilityLabel="Order pickup QR code" width={size} height={size} viewBox={`0 0 ${totalModules} ${totalModules}`}>
      <Rect x={0} y={0} width={totalModules} height={totalModules} fill={bgColor} />
      {runs.map((run, idx) => (
        <Rect
          key={idx}
          x={run.x}
          y={run.y}
          width={run.w}
          height={1}
          fill={fgColor}
        />
      ))}
    </Svg>
  );
});
