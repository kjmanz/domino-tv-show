/**
 * Deterministic pixel-art color matrices (row-major `number[][]`, hex `0xRRGGBB`)
 * for Zone 6 finale domino walls.
 *
 * Orientation convention:
 * - Row 0 is the top of the artwork (mapped toward -Z in world space).
 * - Column 0 is the left of the artwork (mapped toward -X in world space).
 */

export type MuralMatrix = number[][];

function lerpColor(c1: number, c2: number, t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  const r1 = (c1 >> 16) & 0xff;
  const g1 = (c1 >> 8) & 0xff;
  const b1 = c1 & 0xff;
  const r2 = (c2 >> 16) & 0xff;
  const g2 = (c2 >> 8) & 0xff;
  const b2 = c2 & 0xff;
  const r = Math.round(r1 + (r2 - r1) * clamped);
  const g = Math.round(g1 + (g2 - g1) * clamped);
  const b = Math.round(b1 + (b2 - b1) * clamped);
  return (r << 16) | (g << 8) | b;
}

function hash2D(x: number, y: number, seed = 1337): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function hslToHex(h: number, s: number, l: number): number {
  const hue = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (hue < 60) {
    r = c;
    g = x;
  } else if (hue < 120) {
    r = x;
    g = c;
  } else if (hue < 180) {
    g = c;
    b = x;
  } else if (hue < 240) {
    g = x;
    b = c;
  } else if (hue < 300) {
    r = x;
    b = c;
  } else {
    r = c;
    b = x;
  }
  const ri = Math.round((r + m) * 255);
  const gi = Math.round((g + m) * 255);
  const bi = Math.round((b + m) * 255);
  return (ri << 16) | (gi << 8) | bi;
}

function paintDisk(
  grid: number[][],
  cx: number,
  cy: number,
  radius: number,
  color: number,
): void {
  const rows = grid.length;
  const cols = grid[0].length;
  const r2 = radius * radius;
  for (let r = Math.max(0, Math.floor(cy - radius)); r <= Math.min(rows - 1, Math.ceil(cy + radius)); r++) {
    for (let c = Math.max(0, Math.floor(cx - radius)); c <= Math.min(cols - 1, Math.ceil(cx + radius)); c++) {
      const dx = c - cx;
      const dy = r - cy;
      if (dx * dx + dy * dy <= r2) {
        grid[r][c] = color;
      }
    }
  }
}

function paintLine(
  grid: number[][],
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  thickness: number,
  color: number,
): void {
  const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    paintDisk(grid, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, thickness, color);
  }
}

function createFujiSakuraMural(): MuralMatrix {
  const cols = 64;
  const rows = 44;
  const grid: number[][] = Array.from({ length: rows }, () => new Array<number>(cols).fill(0x7ea8c9));

  // 1. Soft woodblock cerulean-to-ivory sky gradient
  for (let r = 0; r < rows; r++) {
    const t = r / (rows - 1);
    let skyColor: number;
    if (t < 0.45) {
      skyColor = lerpColor(0x3b6998, 0x7ea8c9, t / 0.45);
    } else if (t < 0.78) {
      skyColor = lerpColor(0x7ea8c9, 0xdce8f0, (t - 0.45) / 0.33);
    } else {
      skyColor = lerpColor(0xdce8f0, 0xf5ecd8, (t - 0.78) / 0.22);
    }
    for (let c = 0; c < cols; c++) {
      grid[r][c] = skyColor;
    }
  }

  // 2. Warm muted vermilion/gold rising sun & soft halo
  const sunX = 50;
  const sunY = 10;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const d = Math.hypot(c - sunX, r - sunY);
      if (d <= 3.6) {
        grid[r][c] = d <= 2.1 ? 0xe6b86a : 0xd98a54;
      } else if (d <= 6.2) {
        const glow = 1 - (d - 3.6) / 2.6;
        grid[r][c] = lerpColor(grid[r][c], 0xe8cc94, glow * 0.5);
      } else if (d <= 12 && r < 24) {
        const angle = Math.atan2(r - sunY, c - sunX);
        const ray = Math.max(0, Math.cos(angle * 8));
        if (ray > 0.78) {
          grid[r][c] = lerpColor(grid[r][c], 0xf5ecd8, 0.32 * (1 - d / 12));
        }
      }
    }
  }

  // Soft ivory clouds in upper sky
  const clouds: Array<[number, number, number]> = [
    [13, 7, 2.2],
    [16, 6.5, 2.6],
    [19, 7.2, 2.0],
    [40, 6, 1.8],
    [42.5, 5.5, 2.1],
    [45, 6.2, 1.7],
  ];
  for (const [cx, cy, rad] of clouds) {
    paintDisk(grid, cx, cy, rad, 0xf5f2eb);
  }

  // 3. Iconic Mt. Fuji silhouette in deep ukiyo-e indigo-slate & warm ivory snow
  const fujiCenter = 35;
  const summitY = 12;
  const baseY = 34;
  for (let r = summitY; r <= baseY; r++) {
    const progress = (r - summitY) / (baseY - summitY);
    const halfWidth = 4.2 + Math.pow(progress, 1.42) * 23.5;
    const leftEdge = fujiCenter - halfWidth;
    const rightEdge = fujiCenter + halfWidth;

    for (let c = Math.max(0, Math.floor(leftEdge)); c <= Math.min(cols - 1, Math.ceil(rightEdge)); c++) {
      const normX = (c - fujiCenter) / Math.max(1, halfWidth);
      const snowLine = 0.34 + 0.08 * Math.sin(normX * Math.PI * 3.2) + 0.04 * Math.cos(normX * 9);
      if (progress <= snowLine) {
        grid[r][c] = normX < -0.18 ? 0xdce2e8 : 0xf7f4ee;
      } else if (progress <= snowLine + 0.06) {
        grid[r][c] = normX > 0.15 ? 0x8ea6bf : 0x6f89a6;
      } else {
        if (normX > 0.22) {
          grid[r][c] = lerpColor(0x465f82, 0x354b6b, progress);
        } else if (normX < -0.25) {
          grid[r][c] = lerpColor(0x2e4363, 0x22334d, progress);
        } else {
          grid[r][c] = lerpColor(0x3a5275, 0x2e4363, progress);
        }
      }
    }
  }

  // 4. Calm sage & moss green foothills (rows 33..43)
  for (let r = 33; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const hillHeight = 34.5 + 1.4 * Math.sin(c * 0.15) + 0.8 * Math.cos(c * 0.31);
      if (r >= hillHeight) {
        const depth = (r - hillHeight) / (rows - hillHeight);
        const shade = hash2D(c, r, 401);
        const baseGreen = lerpColor(0x7d9687, 0x526b5c, depth);
        grid[r][c] = shade > 0.72 ? lerpColor(baseGreen, 0x99b0a1, 0.35) : baseGreen;
      }
    }
  }

  // 5. Left and right sakura tree trunks & branches in warm umber
  const barkDark = 0x4e3529;
  const barkMid = 0x6e4e3d;
  paintLine(grid, 2, 43, 5, 29, 1.8, barkDark);
  paintLine(grid, 5, 29, 12, 20, 1.3, barkDark);
  paintLine(grid, 12, 20, 21, 13, 0.9, barkMid);
  paintLine(grid, 10, 23, 18, 22, 0.8, barkMid);
  paintLine(grid, 6, 26, 2, 18, 0.9, barkMid);

  paintLine(grid, 62, 34, 57, 23, 1.2, barkDark);
  paintLine(grid, 57, 23, 49, 17, 0.8, barkMid);

  // 6. Soft cherry-blossom pink clusters
  const sakuraPalette = [0xf4e4e7, 0xeed0d7, 0xe8b4be, 0xd996a4, 0xc77d8e];
  const clusters: Array<[number, number, number]> = [
    [4, 15, 3.6],
    [9, 13, 4.0],
    [14, 11, 3.8],
    [20, 11.5, 3.4],
    [24, 14, 2.7],
    [16, 17, 3.3],
    [11, 19, 3.2],
    [19, 21, 2.8],
    [4, 21, 3.4],
    [59, 19, 3.2],
    [54, 16, 3.0],
    [49, 16.5, 2.4],
    [61, 24, 2.8],
  ];

  for (const [cx, cy, rad] of clusters) {
    for (let r = Math.max(0, Math.floor(cy - rad)); r <= Math.min(rows - 1, Math.ceil(cy + rad)); r++) {
      for (let c = Math.max(0, Math.floor(cx - rad)); c <= Math.min(cols - 1, Math.ceil(cx + rad)); c++) {
        const d = Math.hypot(c - cx, r - cy);
        const jitter = hash2D(c, r, 777);
        if (d <= rad * (0.78 + jitter * 0.34)) {
          const idx = Math.min(
            sakuraPalette.length - 1,
            Math.floor((d / Math.max(0.5, rad)) * 2.5 + jitter * 2.5),
          );
          grid[r][c] = sakuraPalette[idx];
        }
      }
    }
  }

  // Drifting sakura petals across the sky and foreground meadow
  for (let r = 6; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const n = hash2D(c, r, 919);
      if (r < 32 && c > 20 && c < 48 && n > 0.968) {
        grid[r][c] = n > 0.985 ? 0xf4e4e7 : 0xe8b4be;
      } else if (r >= 36 && n > 0.92) {
        grid[r][c] = n > 0.96 ? 0xeed0d7 : 0xd996a4;
      }
    }
  }

  return grid;
}

// 11x11 crisp pixel-art glyphs for Celebration Mural ("祝", "制", "覇")
const GLYPH_IWAI: string[] = [
  '....#..#...',
  '.#..#..#...',
  '..#.#..####',
  '#####..#..#',
  '...#...#..#',
  '..##...#..#',
  '.#.#.#.####',
  '#..#....#.#',
  '...#...#..#',
  '...#..#...#',
  '...#.#...##',
];

const GLYPH_SEI: string[] = [
  '..#..#...#.',
  '.#...#...#.',
  '######.#.#.',
  '...#...#.#.',
  '.#####.#.#.',
  '...#...#.#.',
  '.#####.#.#.',
  '.#.#.#.#.#.',
  '.#.#.#...#.',
  '.#.#.##..#.',
  '...#....##.',
];

const GLYPH_HA: string[] = [
  '.#########.',
  '....#.#....',
  '.#########.',
  '.#..#.#..#.',
  '..#..#....#',
  '.####.####.',
  '...#..#..#.',
  '.####.####.',
  '...#..#..#.',
  '.####.#.##.',
  '...#..#..#.',
];

function stampGlyph(
  grid: number[][],
  glyph: string[],
  startCol: number,
  startRow: number,
  fillColor: number,
  shadowColor: number,
): void {
  const rows = grid.length;
  const cols = grid[0].length;
  // Shadow/outline pass first
  for (let gy = 0; gy < glyph.length; gy++) {
    const line = glyph[gy];
    for (let gx = 0; gx < line.length; gx++) {
      if (line[gx] !== '#') continue;
      for (const [ox, oy] of [
        [1, 1],
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ]) {
        const c = startCol + gx + ox;
        const r = startRow + gy + oy;
        if (r >= 1 && r < rows - 1 && c >= 1 && c < cols - 1) {
          grid[r][c] = shadowColor;
        }
      }
    }
  }
  // Main bright glyph pass
  for (let gy = 0; gy < glyph.length; gy++) {
    const line = glyph[gy];
    for (let gx = 0; gx < line.length; gx++) {
      if (line[gx] !== '#') continue;
      const c = startCol + gx;
      const r = startRow + gy;
      if (r >= 1 && r < rows - 1 && c >= 1 && c < cols - 1) {
        grid[r][c] = gy < 4 ? 0xf4e8c6 : fillColor;
      }
    }
  }
}

function paintFirework(
  grid: number[][],
  cx: number,
  cy: number,
  radius: number,
  innerColor: number,
  outerColor: number,
): void {
  const rows = grid.length;
  const cols = grid[0].length;
  const spokes = 12;
  for (let s = 0; s < spokes; s++) {
    const ang = (s / spokes) * Math.PI * 2;
    for (let step = 1; step <= radius; step += 0.85) {
      const c = Math.round(cx + Math.cos(ang) * step);
      const r = Math.round(cy + Math.sin(ang) * step);
      if (r >= 1 && r < rows - 1 && c >= 1 && c < cols - 1) {
        grid[r][c] = step < radius * 0.45 ? innerColor : outerColor;
      }
    }
  }
  paintDisk(grid, cx, cy, 1.3, 0xf7f4ee);
}

function createCelebrationMural(): MuralMatrix {
  const cols = 60;
  const rows = 36;
  const grid: number[][] = Array.from({ length: rows }, () => new Array<number>(cols).fill(0x1b263b));

  // 1. Calm deep navy night sky gradient + soft stars
  for (let r = 0; r < rows; r++) {
    const bg = lerpColor(0x162033, 0x24344d, r / (rows - 1));
    for (let c = 0; c < cols; c++) {
      const star = hash2D(c, r, 521);
      if (star > 0.965) {
        grid[r][c] = star > 0.988 ? 0xe6c88a : 0xdce4ed;
      } else {
        grid[r][c] = bg;
      }
    }
  }

  // 2. Three muted gold, dusty coral, sage, and soft sky starburst fireworks
  paintFirework(grid, 11, 8, 5.5, 0xe6c88a, 0xc97b74);
  paintFirework(grid, 49, 8, 5.5, 0xb8d4e3, 0x7ea8c9);
  paintFirework(grid, 30, 6, 4.2, 0xe6c88a, 0x7d9687);

  // 3. Refined dark slate-navy banner panel with brushed brass border
  for (let r = 13; r <= 27; r++) {
    for (let c = 7; c <= 52; c++) {
      if (r === 13 || r === 27 || c === 7 || c === 52) {
        grid[r][c] = 0xc99c52;
      } else {
        grid[r][c] = 0x1e2c42;
      }
    }
  }

  // 4. Bold kanji "祝 制覇" in muted gold & warm ivory
  stampGlyph(grid, GLYPH_IWAI, 10, 15, 0xd4a44c, 0x111927);
  // Decorative diamond divider
  for (const [dc, dr] of [
    [24, 20],
    [23, 20],
    [25, 20],
    [24, 19],
    [24, 21],
  ]) {
    grid[dr][dc] = 0xd996a4;
  }
  stampGlyph(grid, GLYPH_SEI, 27, 15, 0xf7f4ee, 0x111927);
  stampGlyph(grid, GLYPH_HA, 40, 15, 0xf7f4ee, 0x111927);

  // 5. Lower subtle matte confetti accents
  for (let c = 2; c < cols - 2; c++) {
    for (let r = 29; r < rows - 2; r++) {
      const h = hash2D(c, r, 888);
      if (h > 0.84) {
        grid[r][c] = hslToHex(((c * 23 + r * 47) % 360), 0.3, 0.66);
      }
    }
  }

  // 6. Serene low-saturation pastel border
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (r === 0 || r === rows - 1 || c === 0 || c === cols - 1) {
        const perimeterIdx = c + r * 2;
        grid[r][c] = hslToHex((perimeterIdx * 8) % 360, 0.3, 0.62);
      }
    }
  }

  return grid;
}

function createMiniFujiMural(): MuralMatrix {
  const cols = 30;
  const rows = 20;
  const grid: number[][] = Array.from({ length: rows }, () => new Array<number>(cols).fill(0x7ea8c9));

  // Soft ukiyo-e sky gradient
  for (let r = 0; r < rows; r++) {
    const sky = lerpColor(0x3b6998, 0xf5ecd8, r / (rows - 1));
    for (let c = 0; c < cols; c++) {
      grid[r][c] = sky;
    }
  }

  // Warm muted vermilion/gold rising sun
  paintDisk(grid, 23, 5, 2.3, 0xd98a54);
  paintDisk(grid, 23, 5, 1.3, 0xe6b86a);

  // Mt. Fuji in indigo-slate & warm ivory snow
  const center = 15;
  const summitY = 5;
  const baseY = 15;
  for (let r = summitY; r <= baseY; r++) {
    const p = (r - summitY) / (baseY - summitY);
    const halfW = 2.0 + Math.pow(p, 1.35) * 11.2;
    for (let c = Math.max(0, Math.floor(center - halfW)); c <= Math.min(cols - 1, Math.ceil(center + halfW)); c++) {
      if (p <= 0.36) {
        grid[r][c] = 0xf7f4ee;
      } else {
        grid[r][c] = c < center - 1 ? 0x2e4363 : 0x465f82;
      }
    }
  }

  // Soft sage foreground
  for (let r = 15; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      grid[r][c] = r % 2 === 0 ? 0x7d9687 : 0x5c7566;
    }
  }

  // Compact soft sakura cluster on the left
  paintLine(grid, 1, 19, 4, 11, 0.9, 0x4e3529);
  paintDisk(grid, 4, 9, 2.3, 0xd996a4);
  paintDisk(grid, 7, 8, 1.9, 0xe8b4be);
  paintDisk(grid, 2, 11, 1.7, 0xf4e4e7);

  return grid;
}

/** ~64 columns x 44 rows = 2,816 dominoes */
export const FUJI_SAKURA_MURAL: MuralMatrix = createFujiSakuraMural();

/** ~60 columns x 36 rows = 2,160 dominoes */
export const CELEBRATION_MURAL: MuralMatrix = createCelebrationMural();

/** 30 columns x 20 rows = 600 dominoes */
export const MINI_FUJI_MURAL: MuralMatrix = createMiniFujiMural();
