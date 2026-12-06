// Compact spec-compliant QR Code SVG generator (Byte mode, EC Level L, Versions 1..6)
(function (global) {
  const EXP = new Uint8Array(512);
  const LOG = new Uint8Array(256);
  for (let i = 0, x = 1; i < 255; i++) {
    EXP[i] = x;
    EXP[i + 255] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 256) x ^= 0x11d;
  }

  function gfMul(a, b) {
    return a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]];
  }

  function rsGenerator(degree) {
    let poly = [1];
    for (let i = 0; i < degree; i++) {
      const next = new Array(poly.length + 1).fill(0);
      const factor = EXP[i];
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], factor);
      }
      poly = next;
    }
    return poly;
  }

  function rsEncode(data, ecLen) {
    const gen = rsGenerator(ecLen);
    const res = new Uint8Array(data.length + ecLen);
    res.set(data);
    for (let i = 0; i < data.length; i++) {
      const coef = res[i];
      if (coef !== 0) {
        for (let j = 1; j < gen.length; j++) {
          res[i + j] ^= gfMul(gen[j], coef);
        }
      }
    }
    return res.slice(data.length);
  }

  // Version specs for EC Level L (single block for v1..v5, 2 blocks for v6)
  const VERSIONS = [
    null,
    { size: 21, totalData: 19, ecPerBlock: 7, blocks: 1, align: [] },
    { size: 25, totalData: 34, ecPerBlock: 10, blocks: 1, align: [18] },
    { size: 29, totalData: 55, ecPerBlock: 15, blocks: 1, align: [22] },
    { size: 33, totalData: 80, ecPerBlock: 20, blocks: 1, align: [26] },
    { size: 37, totalData: 108, ecPerBlock: 26, blocks: 1, align: [30] },
    { size: 41, totalData: 136, ecPerBlock: 18, blocks: 2, align: [34] },
  ];

  // Format strings for EC Level L (01) + masks 0..7 (15-bit BCH + XOR 0x5412)
  const FORMAT_L = [
    0x77c4, 0x72f3, 0x7daa, 0x789d,
    0x662f, 0x6318, 0x6c41, 0x6976,
  ];

  function encodeQR(text) {
    const bytes = new TextEncoder().encode(text);
    let ver = 1;
    while (ver < VERSIONS.length) {
      const cap = VERSIONS[ver].totalData - 2; // 4-bit mode + 8-bit len + 4-bit term <= 2 bytes overhead
      if (bytes.length <= cap) break;
      ver++;
    }
    if (ver >= VERSIONS.length) ver = VERSIONS.length - 1;

    const spec = VERSIONS[ver];
    const bits = [];
    const pushBits = (val, n) => {
      for (let i = n - 1; i >= 0; i--) bits.push((val >> i) & 1);
    };

    pushBits(0b0100, 4); // Byte mode
    pushBits(Math.min(bytes.length, spec.totalData - 2), 8);
    for (let i = 0; i < Math.min(bytes.length, spec.totalData - 2); i++) {
      pushBits(bytes[i], 8);
    }
    const maxBits = spec.totalData * 8;
    const term = Math.min(4, maxBits - bits.length);
    pushBits(0, term);
    while (bits.length % 8 !== 0) bits.push(0);

    const codewords = [];
    for (let i = 0; i < bits.length; i += 8) {
      let b = 0;
      for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
      codewords.push(b);
    }
    let padIdx = 0;
    while (codewords.length < spec.totalData) {
      codewords.push(padIdx % 2 === 0 ? 0xec : 0x11);
      padIdx++;
    }

    // Split into blocks & interleave
    const blockDataLen = Math.floor(spec.totalData / spec.blocks);
    const dataBlocks = [];
    const ecBlocks = [];
    let pos = 0;
    for (let b = 0; b < spec.blocks; b++) {
      const slice = codewords.slice(pos, pos + blockDataLen);
      pos += blockDataLen;
      dataBlocks.push(slice);
      ecBlocks.push(Array.from(rsEncode(slice, spec.ecPerBlock)));
    }

    const finalBytes = [];
    for (let i = 0; i < blockDataLen; i++) {
      for (let b = 0; b < spec.blocks; b++) finalBytes.push(dataBlocks[b][i]);
    }
    for (let i = 0; i < spec.ecPerBlock; i++) {
      for (let b = 0; b < spec.blocks; b++) finalBytes.push(ecBlocks[b][i]);
    }

    const n = spec.size;
    const grid = Array.from({ length: n }, () => new Int8Array(n).fill(-1));
    const fixed = Array.from({ length: n }, () => new Uint8Array(n));

    const setFixed = (r, c, val) => {
      if (r < 0 || r >= n || c < 0 || c >= n) return;
      grid[r][c] = val ? 1 : 0;
      fixed[r][c] = 1;
    };

    const drawFinder = (top, left) => {
      for (let r = -1; r <= 7; r++) {
        for (let c = -1; c <= 7; c++) {
          const rr = top + r;
          const cc = left + c;
          if (rr < 0 || rr >= n || cc < 0 || cc >= n) continue;
          const isBorder = r === -1 || r === 7 || c === -1 || c === 7;
          const isOuter = r === 0 || r === 6 || c === 0 || c === 6;
          const isInner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
          setFixed(rr, cc, !isBorder && (isOuter || isInner));
        }
      }
    };

    drawFinder(0, 0);
    drawFinder(0, n - 7);
    drawFinder(n - 7, 0);

    // Timing patterns
    for (let i = 8; i < n - 8; i++) {
      setFixed(6, i, i % 2 === 0);
      setFixed(i, 6, i % 2 === 0);
    }

    // Alignment patterns
    for (const ac of spec.align) {
      for (let r = -2; r <= 2; r++) {
        for (let c = -2; c <= 2; c++) {
          const on = Math.abs(r) === 2 || Math.abs(c) === 2 || (r === 0 && c === 0);
          setFixed(ac + r, ac + c, on);
        }
      }
    }

    // Dark module & reserve format info
    setFixed(n - 8, 8, 1);
    for (let i = 0; i < 9; i++) {
      if (!fixed[8][i]) setFixed(8, i, 0);
      if (!fixed[i][8]) setFixed(i, 8, 0);
    }
    for (let i = 0; i < 8; i++) {
      if (!fixed[8][n - 1 - i]) setFixed(8, n - 1 - i, 0);
      if (!fixed[n - 1 - i][8]) setFixed(n - 1 - i, 8, 0);
    }

    // Place data bits in zig-zag
    const bitStream = [];
    for (const byte of finalBytes) {
      for (let i = 7; i >= 0; i--) bitStream.push((byte >> i) & 1);
    }
    let bitIdx = 0;
    let dirUp = true;
    for (let col = n - 1; col > 0; col -= 2) {
      if (col === 6) col--;
      for (let step = 0; step < n; step++) {
        const r = dirUp ? n - 1 - step : step;
        for (let dx = 0; dx < 2; dx++) {
          const c = col - dx;
          if (!fixed[r][c]) {
            grid[r][c] = bitIdx < bitStream.length ? bitStream[bitIdx++] : 0;
          }
        }
      }
      dirUp = !dirUp;
    }

    const maskFns = [
      (r, c) => (r + c) % 2 === 0,
      (r) => r % 2 === 0,
      (_r, c) => c % 3 === 0,
      (r, c) => (r + c) % 3 === 0,
      (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
      (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
      (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
      (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
    ];

    let bestGrid = null;
    let bestScore = Infinity;

    for (let m = 0; m < 8; m++) {
      const cand = grid.map((row) => Int8Array.from(row));
      const fn = maskFns[m];
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          if (!fixed[r][c] && fn(r, c)) cand[r][c] ^= 1;
        }
      }
      // Write format bits
      const fmt = FORMAT_L[m];
      for (let i = 0; i < 6; i++) cand[8][i] = (fmt >> (14 - i)) & 1;
      cand[8][7] = (fmt >> 8) & 1;
      cand[8][8] = (fmt >> 7) & 1;
      cand[7][8] = (fmt >> 6) & 1;
      for (let i = 0; i < 6; i++) cand[5 - i][8] = (fmt >> (5 - i)) & 1;

      for (let i = 0; i < 7; i++) cand[n - 1 - i][8] = (fmt >> (14 - i)) & 1;
      for (let i = 0; i < 8; i++) cand[8][n - 8 + i] = (fmt >> (7 - i)) & 1;

      // Simple penalty score (runs + balance)
      let score = 0;
      let dark = 0;
      for (let r = 0; r < n; r++) {
        let runR = 1;
        let runC = 1;
        for (let c = 0; c < n; c++) {
          dark += cand[r][c];
          if (c > 0) {
            if (cand[r][c] === cand[r][c - 1]) {
              runR++;
              if (runR === 5) score += 3;
              else if (runR > 5) score += 1;
            } else runR = 1;

            if (cand[c][r] === cand[c - 1][r]) {
              runC++;
              if (runC === 5) score += 3;
              else if (runC > 5) score += 1;
            } else runC = 1;
          }
          if (r < n - 1 && c < n - 1) {
            const v = cand[r][c];
            if (v === cand[r][c + 1] && v === cand[r + 1][c] && v === cand[r + 1][c + 1]) {
              score += 3;
            }
          }
        }
      }
      const pct = Math.abs((dark * 100) / (n * n) - 50);
      score += Math.floor(pct / 5) * 10;

      if (score < bestScore) {
        bestScore = score;
        bestGrid = cand;
      }
    }
    return bestGrid;
  }

  global.createQRSvg = function (text, sizePx = 190) {
    const grid = encodeQR(text);
    const n = grid.length;
    const quiet = 3;
    const total = n + quiet * 2;
    let paths = '';
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (grid[r][c]) {
          paths += `M${c + quiet},${r + quiet}h1v1h-1z`;
        }
      }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${sizePx}" height="${sizePx}" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="#ffffff" rx="1.5"/><path d="${paths}" fill="#090d1a"/></svg>`;
  };
})(window);
