/**
 * Pressure: makes the air that enters every cell come out of it. Multigrid with columns solved exactly, because cells
 * near the ground are flat. Cells are stored column by column (z turns fastest); a face with a zero coefficient is closed.
 */

export interface Level {
  nx: number;
  ny: number;
  nz: number;
  /** Coefficient of the face before the cell, on x, y and z; closed on the border. */
  cx: Float32Array;
  cy: Float32Array;
  cz: Float32Array;
  p: Float32Array;
  b: Float32Array;
  /** Factors of the columns: inverse pivot, and upper term. */
  inv: Float32Array;
  up: Float32Array;
  r: Float32Array;
}

function level(nx: number, ny: number, nz: number): Level {
  const n = nx * ny * nz;
  // One more slab and row, always closed, so that the face after the last cell can be read.
  const m = (nx + 1) * ny * nz + nz + 1;
  const a = () => new Float32Array(m);
  return { nx, ny, nz, cx: a(), cy: a(), cz: a(), p: new Float32Array(n), b: new Float32Array(n), inv: new Float32Array(n), up: new Float32Array(n), r: new Float32Array(n) };
}

export class Pressure {
  readonly levels: Level[] = [];
  readonly x: Float32Array;
  private readonly d: Float32Array;
  private readonly q: Float32Array;

  constructor(nx: number, ny: number, nz: number) {
    this.levels.push(level(nx, ny, nz));
    const n = nx * ny * nz;
    this.x = new Float32Array(n); this.d = new Float32Array(n); this.q = new Float32Array(n);
    while (nx > 4 || ny > 4) {
      nx = Math.ceil(nx / 2);
      ny = Math.ceil(ny / 2);
      this.levels.push(level(nx, ny, nz));
    }
  }

  /** After the coefficients of the finest level were written. */
  prepare(): void {
    for (let l = 1; l < this.levels.length; l++) coarsen(this.levels[l - 1], this.levels[l]);
    for (const l of this.levels) factor(l);
  }

  /**
   * Conjugate gradients, each step helped by one round of multigrid: stays stable around any building. The right side
   * is in `b` of the finest level, the answer in `x`. Stops when `keep` of the error is left.
   */
  solve(rounds: number, keep: number): number {
    const f = this.levels[0];
    const { b, p, r } = f;
    const { x, d, q } = this;
    const n = x.length;
    x.fill(0); d.fill(0);
    let first = 0;
    for (let c = 0; c < n; c++) first += b[c] * b[c];
    let rz = 0;
    let left = first;
    for (let i = 0; i < rounds && left > keep * keep * first; i++) {
      p.fill(0);
      this.cycle(0);
      let next = 0;
      for (let c = 0; c < n; c++) next += b[c] * p[c];
      const beta = rz ? next / rz : 0;
      rz = next;
      for (let c = 0; c < n; c++) d[c] = p[c] + beta * d[c];
      multiply(f, d, q);
      let dq = 0;
      for (let c = 0; c < n; c++) dq += d[c] * q[c];
      if (!(dq > 0)) break;
      const a = rz / dq;
      left = 0;
      for (let c = 0; c < n; c++) { x[c] += a * d[c]; b[c] -= a * q[c]; left += b[c] * b[c]; }
    }
    r.fill(0);
    return Math.sqrt(left / (first || 1));
  }

  private cycle(l: number): void {
    const f = this.levels[l];
    if (l === this.levels.length - 1) {
      for (let s = 0; s < 13; s++) smooth(f, s & 1);
      return;
    }
    smooth(f, 0); smooth(f, 1);
    residual(f);
    const c = this.levels[l + 1];
    restrict(f, c);
    c.p.fill(0);
    this.cycle(l + 1);
    prolong(c, f);
    smooth(f, 1); smooth(f, 0);
  }
}

const SOFT = 0.6;
function coarsen(f: Level, c: Level): void {
  c.cx.fill(0); c.cy.fill(0); c.cz.fill(0);
  const { nz } = f;
  for (let i = 0; i < f.nx; i++) for (let j = 0; j < f.ny; j++) {
    let a = (i * f.ny + j) * nz;
    let b = ((i >> 1) * c.ny + (j >> 1)) * nz;
    const [x, y] = [!(i & 1), !(j & 1)];
    for (let k = 0; k < nz; k++, a++, b++) {
      // Nearly halved: flat steps between coarse cells would otherwise make them twice too stiff.
      if (x) c.cx[b] += SOFT * f.cx[a];
      if (y) c.cy[b] += SOFT * f.cy[a];
      c.cz[b] += f.cz[a];
    }
  }
}

function factor(l: Level): void {
  const { nx, ny, nz, cx, cy, cz, inv, up } = l;
  const sx = ny * nz;
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    let c = (i * ny + j) * nz;
    let before = 0;
    for (let k = 0; k < nz; k++, c++) {
      const top = k < nz - 1 ? cz[c + 1] : 0;
      const d = cx[c] + cx[c + sx] + cy[c] + (j < ny - 1 ? cy[c + nz] : 0) + cz[c] + top;
      if (d <= 0) { inv[c] = 0; up[c] = 0; before = 0; continue; }
      const piv = d * 1.000001 - cz[c] * before;
      inv[c] = 1 / piv;
      up[c] = before = top / piv;
    }
  }
}

/** Every other column, exactly, from what its neighbours say. */
function smooth(l: Level, colour: number): void {
  const { nx, ny, nz, cx, cy, cz, inv, up, p, b } = l;
  const sx = ny * nz;
  for (let i = 0; i < nx; i++) {
    const [w, e] = [i > 0, i < nx - 1];
    for (let j = (i + colour) & 1; j < ny; j += 2) {
      const c0 = (i * ny + j) * nz;
      const [s, n] = [j > 0, j < ny - 1];
      let y = 0;
      for (let k = 0, c = c0; k < nz; k++, c++) {
        let r = b[c];
        if (w) r += cx[c] * p[c - sx];
        if (e) r += cx[c + sx] * p[c + sx];
        if (s) r += cy[c] * p[c - nz];
        if (n) r += cy[c + nz] * p[c + nz];
        p[c] = y = (r + cz[c] * y) * inv[c];
      }
      for (let k = nz - 2, c = c0 + nz - 2; k >= 0; k--, c--) p[c] += up[c] * p[c + 1];
    }
  }
}

function residual(l: Level): void {
  const { nx, ny, nz, cx, cy, cz, p, b, r } = l;
  const sx = ny * nz;
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    for (let k = 0, c = (i * ny + j) * nz; k < nz; k++, c++) {
      const q = p[c];
      let s = b[c];
      if (i > 0) s += cx[c] * (p[c - sx] - q);
      if (i < nx - 1) s += cx[c + sx] * (p[c + sx] - q);
      if (j > 0) s += cy[c] * (p[c - nz] - q);
      if (j < ny - 1) s += cy[c + nz] * (p[c + nz] - q);
      if (k > 0) s += cz[c] * (p[c - 1] - q);
      if (k < nz - 1) s += cz[c + 1] * (p[c + 1] - q);
      r[c] = s;
    }
  }
}

function multiply(l: Level, p: Float32Array, out: Float32Array): void {
  const { nx, ny, nz, cx, cy, cz } = l;
  const sx = ny * nz;
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    for (let k = 0, c = (i * ny + j) * nz; k < nz; k++, c++) {
      const q = p[c];
      let s = 0;
      if (i > 0) s += cx[c] * (q - p[c - sx]);
      if (i < nx - 1) s += cx[c + sx] * (q - p[c + sx]);
      if (j > 0) s += cy[c] * (q - p[c - nz]);
      if (j < ny - 1) s += cy[c + nz] * (q - p[c + nz]);
      if (k > 0) s += cz[c] * (q - p[c - 1]);
      if (k < nz - 1) s += cz[c + 1] * (q - p[c + 1]);
      out[c] = s;
    }
  }
}

function restrict(f: Level, c: Level): void {
  c.b.fill(0);
  const { nz } = f;
  for (let i = 0; i < f.nx; i++) for (let j = 0; j < f.ny; j++) {
    let a = (i * f.ny + j) * nz;
    let b = ((i >> 1) * c.ny + (j >> 1)) * nz;
    for (let k = 0; k < nz; k++) c.b[b++] += f.r[a++];
  }
}

function prolong(c: Level, f: Level): void {
  const { nz } = f;
  for (let i = 0; i < f.nx; i++) for (let j = 0; j < f.ny; j++) {
    let a = (i * f.ny + j) * nz;
    let b = ((i >> 1) * c.ny + (j >> 1)) * nz;
    for (let k = 0; k < nz; k++) f.p[a++] += c.p[b++];
  }
}
