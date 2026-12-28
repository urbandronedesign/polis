/**
 * Mean wind around buildings on a coarse grid: steady flow equations (mass and momentum) with a one-equation model of
 * turbulence (Prandtl: the energy of the gusts is carried by the wind, the size of the eddies comes from the distance
 * to the walls). Solved by SIMPLEC on a staggered grid. The wind blows along +x. Pure, usable in a worker.
 */

import { Pressure } from './poisson';

const KAPPA = 0.41;
/** Standard constant: 0.09^(1/4). */
const C1 = 0.5477;
/** Air shut in a narrow courtyard hardly moves: a little friction (m/s) and thickness (m²/s) keep its equations solvable. */
const STILL = 0.05;
const THICK = 0.02;
/** Ghost layers on each side. */
export const G = 2;

export interface Box3 {
  /** Sizes of the cells, m. The ground is at z = 0. */
  hx: Float64Array;
  hy: Float64Array;
  hz: Float64Array;
}
export interface Inflow { u(z: number): number; k(z: number): number }
export interface FlowOptions {
  /** Roughness of the ground between the buildings, m. */
  z0Ground: number;
  z0Wall: number;
  /** Share of the second-order correction; 0 = very smeared. */
  sharp: number;
  relax: number;
  /** Largest size of the eddies, m. */
  lMax: number;
}
export const DEFAULTS: FlowOptions = { z0Ground: 0.03, z0Wall: 0.03, sharp: 1, relax: 0.9, lMax: 40 };

export class Flow {
  readonly nx: number;
  readonly ny: number;
  readonly nz: number;
  readonly sx: number;
  readonly sy: number;
  /** Speeds on the faces before each cell. */
  readonly u: Float32Array;
  readonly v: Float32Array;
  readonly w: Float32Array;
  readonly p: Float32Array;
  /** Energy of the gusts, m²/s². */
  readonly k: Float32Array;
  readonly nu: Float32Array;
  readonly o: FlowOptions;
  private readonly au: Uint8Array;
  private readonly av: Uint8Array;
  private readonly aw: Uint8Array;
  private readonly du: Float32Array;
  private readonly dv: Float32Array;
  private readonly dw: Float32Array;
  private readonly wall: Uint8Array;
  private readonly dist: Float32Array;
  private readonly strain: Float32Array;
  private readonly hx: Float64Array;
  private readonly hy: Float64Array;
  private readonly hz: Float64Array;
  private readonly pressure: Pressure;
  private inflowRate = 0;
  /** Mass that the last step had to correct, as a share of what enters. */
  imbalance = 1;

  /** `solid`: with the ghost layers, z fastest (see `at`). */
  constructor(readonly box: Box3, readonly solid: Uint8Array, readonly inflow: Inflow, o: Partial<FlowOptions> = {}) {
    this.o = { ...DEFAULTS, ...o };
    const [nx, ny, nz] = [box.hx.length, box.hy.length, box.hz.length];
    this.nx = nx; this.ny = ny; this.nz = nz;
    this.sy = nz + 2 * G;
    this.sx = (ny + 2 * G) * this.sy;
    const pad = (h: Float64Array) => { const r = new Float64Array(h.length + 2 * G); for (let i = 0; i < r.length; i++) r[i] = h[Math.min(h.length - 1, Math.max(0, i - G))]; return r; };
    this.hx = pad(box.hx); this.hy = pad(box.hy); this.hz = pad(box.hz);
    const n = (nx + 2 * G) * this.sx;
    const f = () => new Float32Array(n);
    this.u = f(); this.v = f(); this.w = f(); this.p = f(); this.k = f(); this.nu = f();
    this.du = f(); this.dv = f(); this.dw = f(); this.dist = f(); this.strain = f();
    this.au = new Uint8Array(n); this.av = new Uint8Array(n); this.aw = new Uint8Array(n); this.wall = new Uint8Array(n);
    const { sx, sy } = this;
    for (let c = 0; c < n; c++) {
      this.au[c] = c >= sx && !solid[c] && !solid[c - sx] ? 1 : 0;
      this.av[c] = c >= sy && !solid[c] && !solid[c - sy] ? 1 : 0;
      this.aw[c] = c >= 1 && !solid[c] && !solid[c - 1] ? 1 : 0;
    }
    this.distances();
    let z = 0;
    const um: number[] = [];
    const km: number[] = [];
    for (let k = 0; k < nz + 2 * G; k++) {
      const h = this.hz[k];
      const mid = k < G ? 0 : z + h / 2;
      if (k >= G) z += h;
      um.push(k < G ? 0 : inflow.u(mid)); km.push(inflow.k(Math.max(mid, 0.1)));
    }
    for (let i = 0; i < nx + 2 * G; i++) for (let j = 0; j < ny + 2 * G; j++) for (let k = 0; k < nz + 2 * G; k++) {
      const c = i * sx + j * sy + k;
      if (this.au[c] || (i < G && k >= G)) this.u[c] = um[k];
      if (!solid[c]) { this.k[c] = km[k]; }
    }
    for (let j = G; j < G + ny; j++) for (let k = G; k < G + nz; k++) this.inflowRate += this.u[this.at(G, j, k)] * this.hy[j] * this.hz[k];
    this.pressure = new Pressure(nx, ny, nz);
    this.eddies();
    this.borders();
  }

  /** Cell (i, j, k) counted with the ghost layers. */
  at(i: number, j: number, k: number): number { return i * this.sx + j * this.sy + k; }

  /** Distance to the nearest wall or ground: across on each level, and straight down. */
  private distances(): void {
    const { nx, ny, nz, sx, sy, solid, dist, hx, hy, hz } = this;
    dist.fill(1e6);
    for (let c = 0; c < dist.length; c++) if (solid[c]) dist[c] = 0;
    const [I, J] = [nx + 2 * G, ny + 2 * G];
    const pass = (i: number, j: number, di: number, dj: number, c: number, o: number) => {
      if (i + di < 0 || i + di >= I || j + dj < 0 || j + dj >= J) return;
      const step = Math.hypot(di * hx[i], dj * hy[j]);
      // From a solid cell the wall is half a cell away.
      const d = dist[c + o] + (solid[c + o] ? step / 2 : step);
      if (d < dist[c]) dist[c] = d;
    };
    for (let i = 0; i < I; i++) for (let j = 0; j < J; j++) for (let k = G; k < G + nz; k++) {
      const c = i * sx + j * sy + k;
      if (solid[c]) continue;
      pass(i, j, -1, 0, c, -sx); pass(i, j, 0, -1, c, -sy); pass(i, j, -1, -1, c, -sx - sy); pass(i, j, -1, 1, c, -sx + sy);
    }
    for (let i = I - 1; i >= 0; i--) for (let j = J - 1; j >= 0; j--) for (let k = G; k < G + nz; k++) {
      const c = i * sx + j * sy + k;
      if (solid[c]) continue;
      pass(i, j, 1, 0, c, sx); pass(i, j, 0, 1, c, sy); pass(i, j, 1, 1, c, sx + sy); pass(i, j, 1, -1, c, sx - sy);
    }
    for (let i = G; i < G + nx; i++) for (let j = G; j < G + ny; j++) {
      let above = 0;
      for (let k = G; k < G + nz; k++) {
        const c = i * sx + j * sy + k;
        if (solid[c]) { above = 0; continue; }
        dist[c] = Math.min(dist[c], above + hz[k] / 2);
        above += hz[k];
        if (solid[c - 1] || solid[c + 1] || solid[c - sx] || solid[c + sx] || solid[c - sy] || solid[c + sy]) this.wall[c] = 1;
      }
    }
  }

  /** Values just outside the box: what enters is given, the sides are smooth, the air leaves freely. */
  private borders(): void {
    const { nx, ny, nz, sx, sy, u, v, w, k: e, nu } = this;
    for (const q of [u, w, e, nu]) {
      for (let i = 0; i < nx + 2 * G; i++) for (let k = 0; k < nz + 2 * G; k++) {
        const c = i * sx + k;
        q[c] = q[c + sy] = q[c + G * sy];
        const l = c + (ny + G - 1) * sy;
        q[l + sy] = q[l + 2 * sy] = q[l];
      }
    }
    const last = (nx + G - 1) * sx;
    let out = 0;
    for (let j = G; j < G + ny; j++) for (let k = G; k < G + nz; k++) {
      const c = last + j * sy + k;
      u[c + sx] = Math.max(0, u[c]);
      out += u[c + sx] * this.hy[j] * this.hz[k];
    }
    const scale = this.inflowRate / Math.max(1e-9, out);
    for (let c = last; c < last + sx; c++) { u[c + sx] *= scale; for (const q of [v, w, e, nu]) q[c + sx] = q[c + 2 * sx < q.length ? c + 2 * sx : c + sx] = q[c]; }
    for (let i = G; i < nx + 2 * G; i++) for (let j = 0; j < ny + 2 * G; j++) {
      const c = i * sx + j * sy + nz + G - 1;
      nu[c + 1] = nu[c]; e[c + 1] = e[c]; v[c + 1] = v[c];
    }
  }

  /** Eddy viscosity from the energy of the gusts, and how much the wind is sheared. */
  private eddies(): void {
    const { nx, ny, nz, sx, sy, u, v, w, k: e, nu, solid, dist, strain, wall, hx, hy, hz } = this;
    const { lMax, z0Ground, z0Wall } = this.o;
    const rough = Math.max(z0Ground, z0Wall);
    for (let i = G; i < G + nx; i++) for (let j = G; j < G + ny; j++) {
      const [ix, iy] = [1 / hx[i], 1 / hy[j]];
      const [ex, ey] = [0.25 * ix, 0.25 * iy];
      for (let k = G, c = i * sx + j * sy + G; k < G + nz; k++, c++) {
        if (solid[c]) continue;
        const d = dist[c];
        let s2: number;
        if (wall[c]) {
          const a = u[c] + u[c + sx];
          const b = v[c] + v[c + sy];
          const g = w[c] + w[c + 1];
          const y = Math.max(d, 3 * rough);
          s2 = (0.25 * (a * a + b * b + g * g)) / (y * Math.log(y / rough)) ** 2;
        } else {
          const iz = 1 / hz[k];
          const ez = 0.25 * iz;
          const a = (u[c + sx] - u[c]) * ix;
          const b = (v[c + sy] - v[c]) * iy;
          const g = (w[c + 1] - w[c]) * iz;
          const xy = (u[c + sy] + u[c + sy + sx] - u[c - sy] - u[c - sy + sx]) * ey + (v[c + sx] + v[c + sx + sy] - v[c - sx] - v[c - sx + sy]) * ex;
          const xz = (u[c + 1] + u[c + 1 + sx] - u[c - 1] - u[c - 1 + sx]) * ez + (w[c + sx] + w[c + sx + 1] - w[c - sx] - w[c - sx + 1]) * ex;
          const yz = (v[c + 1] + v[c + 1 + sy] - v[c - 1] - v[c - 1 + sy]) * ez + (w[c + sy] + w[c + sy + 1] - w[c - sy] - w[c - sy + 1]) * ey;
          s2 = 2 * (a * a + b * b + g * g) + xy * xy + xz * xz + yz * yz;
        }
        strain[c] = s2;
        const l = Math.min(KAPPA * d, lMax);
        // Durbin's bound: without it, false gusts appear where the wind meets a wall.
        nu[c] = Math.min(C1 * l * Math.sqrt(e[c]), (0.35 * e[c]) / (Math.sqrt(s2) + 1e-6)) + THICK;
      }
    }
  }

  /** New speeds along x (`alongX`) or y, written in place, with how much the pressure may still move them (`room`). */
  private across(alongX: boolean): void {
    const { nx, ny, nz, sx, sy, w, p, nu, hz } = this;
    const [q, r, act, room] = alongX ? [this.u, this.v, this.au, this.du] : [this.v, this.u, this.av, this.dv];
    const [sa, sb] = alongX ? [sx, sy] : [sy, sx];
    const [HA, HB] = alongX ? [this.hx, this.hy] : [this.hy, this.hx];
    const { sharp, relax, z0Ground, z0Wall } = this.o;
    const cg = (KAPPA / Math.log(hz[G] / 2 / z0Ground)) ** 2;
    for (let i = alongX ? G + 1 : G; i < G + nx; i++) for (let j = alongX ? G : G + 1; j < G + ny; j++) {
      const [a, b] = alongX ? [i, j] : [j, i];
      const [h0, h1, hb] = [HA[a - 1], HA[a], HB[b]];
      const da = 0.5 * (h0 + h1);
      const [w0, w1] = [h0 / (2 * da), h1 / (2 * da)];
      const [dn, ds] = [0.5 * (hb + HB[b + 1]), 0.5 * (hb + HB[b - 1])];
      const cw = (KAPPA / Math.log(Math.max(hb / 2, 3 * z0Wall) / z0Wall)) ** 2;
      for (let k = G, c = i * sx + j * sy + G; k < G + nz; k++, c++) {
        if (!act[c]) continue;
        const h = hz[k];
        const q0 = q[c];
        const speed = Math.abs(q0);
        const A = hb * h;
        const B = da * h;
        const T = da * hb;
        const qe = q[c + sa];
        const qw = q[c - sa];
        const qn = q[c + sb];
        const qs = q[c - sb];
        const qt = q[c + 1];
        const qb = q[c - 1];
        let ap = 0;
        let rhs = 0;
        // Each face carries the value from upwind, corrected towards second order without new peaks (van Leer).
        // Ahead and behind.
        let F = 0.5 * (q0 + qe) * A;
        let D = (nu[c] * A) / h1;
        let an = D + (F < 0 ? -F : 0);
        ap += an; rhs += an * qe;
        let x1 = qe - q0;
        let x0 = F > 0 ? q0 - qw : q[c + 2 * sa] - qe;
        if (x1 * x0 > 0) rhs -= (sharp * Math.abs(F) * (x1 * x0)) / (x1 + x0);
        F = 0.5 * (q0 + qw) * A;
        D = (nu[c - sa] * A) / h0;
        an = D + (F > 0 ? F : 0);
        ap += an; rhs += an * qw;
        x1 = q0 - qw;
        x0 = F > 0 ? qw - q[c - 2 * sa] : qe - q0;
        if (x1 * x0 > 0) rhs += (sharp * Math.abs(F) * (x1 * x0)) / (x1 + x0);
        // To each side.
        if (act[c + sb]) {
          F = (r[c + sb] * w1 + r[c + sb - sa] * w0) * B;
          D = (0.25 * (nu[c] + nu[c - sa] + nu[c + sb] + nu[c + sb - sa]) * B) / dn;
          an = D + (F < 0 ? -F : 0);
          ap += an; rhs += an * qn;
          x1 = qn - q0; x0 = F > 0 ? q0 - qs : q[c + 2 * sb] - qn;
          if (x1 * x0 > 0) rhs -= (sharp * Math.abs(F) * (x1 * x0)) / (x1 + x0);
        } else ap += cw * (speed + STILL) * B;
        if (act[c - sb]) {
          F = (r[c] * w1 + r[c - sa] * w0) * B;
          D = (0.25 * (nu[c] + nu[c - sa] + nu[c - sb] + nu[c - sb - sa]) * B) / ds;
          an = D + (F > 0 ? F : 0);
          ap += an; rhs += an * qs;
          x1 = q0 - qs; x0 = F > 0 ? qs - q[c - 2 * sb] : qn - q0;
          if (x1 * x0 > 0) rhs += (sharp * Math.abs(F) * (x1 * x0)) / (x1 + x0);
        } else ap += cw * (speed + STILL) * B;
        // Above and below.
        if (act[c + 1]) {
          F = (w[c + 1] * w1 + w[c + 1 - sa] * w0) * T;
          D = (0.25 * (nu[c] + nu[c - sa] + nu[c + 1] + nu[c + 1 - sa]) * T) / (0.5 * (h + hz[k + 1]));
          an = D + (F < 0 ? -F : 0);
          ap += an; rhs += an * qt;
          x1 = qt - q0; x0 = F > 0 ? q0 - qb : q[c + 2] - qt;
          if (x1 * x0 > 0) rhs -= (sharp * Math.abs(F) * (x1 * x0)) / (x1 + x0);
        } else ap += cw * (speed + STILL) * T;
        if (act[c - 1]) {
          F = (w[c] * w1 + w[c - sa] * w0) * T;
          D = (0.25 * (nu[c] + nu[c - sa] + nu[c - 1] + nu[c - 1 - sa]) * T) / (0.5 * (h + hz[k - 1]));
          an = D + (F > 0 ? F : 0);
          ap += an; rhs += an * qb;
          x1 = q0 - qb; x0 = F > 0 ? qb - q[c - 2] : qt - q0;
          if (x1 * x0 > 0) rhs += (sharp * Math.abs(F) * (x1 * x0)) / (x1 + x0);
        } else ap += (k === G ? cg : cw) * (speed + STILL) * T;
        const hold = ap * (1 / relax - 1) + 1e-6 * A;
        q[c] = (rhs + hold * q0 + (p[c - sa] - p[c]) * A) / (ap + hold);
        room[c] = A / hold;
      }
    }
  }

  private upward(): void {
    const { nx, ny, nz, sx, sy, u, v, w: q, p, nu, hx, hy, hz, aw, dw } = this;
    const { sharp, relax, z0Wall } = this.o;
    for (let i = G; i < G + nx; i++) for (let j = G; j < G + ny; j++) {
      const [a, b] = [hx[i], hy[j]];
      const T = a * b;
      const [de, dW, dn, ds] = [0.5 * (a + hx[i + 1]), 0.5 * (a + hx[i - 1]), 0.5 * (b + hy[j + 1]), 0.5 * (b + hy[j - 1])];
      const cw = (KAPPA / Math.log(Math.max(a / 2, 3 * z0Wall) / z0Wall)) ** 2;
      for (let k = G + 1, c = i * sx + j * sy + G + 1; k < G + nz; k++, c++) {
        if (!aw[c]) continue;
        const h0 = hz[k - 1];
        const h1 = hz[k];
        const dz = 0.5 * (h0 + h1);
        const w0 = h0 / (2 * dz);
        const w1 = h1 / (2 * dz);
        const q0 = q[c];
        const speed = Math.abs(q0);
        const X = b * dz;
        const Y = a * dz;
        let ap = 0;
        let rhs = 0;
        let x1: number;
        let x0: number;
        let F: number;
        let an: number;
        if (aw[c + sx]) {
          F = (u[c + sx] * w1 + u[c + sx - 1] * w0) * X;
          an = (0.25 * (nu[c] + nu[c - 1] + nu[c + sx] + nu[c + sx - 1]) * X) / de + (F < 0 ? -F : 0);
          ap += an; rhs += an * q[c + sx];
          x1 = q[c + sx] - q0; x0 = F > 0 ? q0 - q[c - sx] : q[c + 2 * sx] - q[c + sx];
          if (x1 * x0 > 0) rhs -= (sharp * Math.abs(F) * (x1 * x0)) / (x1 + x0);
        } else ap += cw * (speed + STILL) * X;
        if (aw[c - sx]) {
          F = -(u[c] * w1 + u[c - 1] * w0) * X;
          an = (0.25 * (nu[c] + nu[c - 1] + nu[c - sx] + nu[c - sx - 1]) * X) / dW + (F < 0 ? -F : 0);
          ap += an; rhs += an * q[c - sx];
          x1 = q[c - sx] - q0; x0 = F > 0 ? q0 - q[c + sx] : q[c - 2 * sx] - q[c - sx];
          if (x1 * x0 > 0) rhs -= (sharp * Math.abs(F) * (x1 * x0)) / (x1 + x0);
        } else ap += cw * (speed + STILL) * X;
        if (aw[c + sy]) {
          F = (v[c + sy] * w1 + v[c + sy - 1] * w0) * Y;
          an = (0.25 * (nu[c] + nu[c - 1] + nu[c + sy] + nu[c + sy - 1]) * Y) / dn + (F < 0 ? -F : 0);
          ap += an; rhs += an * q[c + sy];
          x1 = q[c + sy] - q0; x0 = F > 0 ? q0 - q[c - sy] : q[c + 2 * sy] - q[c + sy];
          if (x1 * x0 > 0) rhs -= (sharp * Math.abs(F) * (x1 * x0)) / (x1 + x0);
        } else ap += cw * (speed + STILL) * Y;
        if (aw[c - sy]) {
          F = -(v[c] * w1 + v[c - 1] * w0) * Y;
          an = (0.25 * (nu[c] + nu[c - 1] + nu[c - sy] + nu[c - sy - 1]) * Y) / ds + (F < 0 ? -F : 0);
          ap += an; rhs += an * q[c - sy];
          x1 = q[c - sy] - q0; x0 = F > 0 ? q0 - q[c + sy] : q[c - 2 * sy] - q[c - sy];
          if (x1 * x0 > 0) rhs -= (sharp * Math.abs(F) * (x1 * x0)) / (x1 + x0);
        } else ap += cw * (speed + STILL) * Y;
        F = 0.5 * (q0 + q[c + 1]) * T;
        an = (nu[c] * T) / h1 + (F < 0 ? -F : 0);
        ap += an; rhs += an * q[c + 1];
        F = -0.5 * (q0 + q[c - 1]) * T;
        an = (nu[c - 1] * T) / h0 + (F < 0 ? -F : 0);
        ap += an; rhs += an * q[c - 1];
        const hold = ap * (1 / relax - 1) + 1e-6 * T;
        q[c] = (rhs + hold * q0 + (p[c - 1] - p[c]) * T) / (ap + hold);
        dw[c] = T / hold;
      }
    }
  }

  private project(cycles: number): void {
    const { nx, ny, nz, sx, sy, u, v, w, p, du, dv, dw, au, av, aw, hx, hy, hz, solid } = this;
    const f = this.pressure.levels[0];
    let bad = 0;
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      const [a, b] = [hx[i + G], hy[j + G]];
      let c = (i + G) * sx + (j + G) * sy + G;
      let m = (i * ny + j) * nz;
      for (let k = 0; k < nz; k++, c++, m++) {
        const h = hz[k + G];
        f.cx[m] = i && au[c] ? du[c] * b * h : 0;
        f.cy[m] = j && av[c] ? dv[c] * a * h : 0;
        f.cz[m] = k && aw[c] ? dw[c] * a * b : 0;
        f.b[m] = solid[c] ? 0 : (u[c] - u[c + sx]) * b * h + (v[c] - v[c + sy]) * a * h + (w[c] - w[c + 1]) * a * b;
        bad += Math.abs(f.b[m]);
      }
    }
    this.imbalance = bad / this.inflowRate;
    this.pressure.prepare();
    this.pressure.solve(cycles, 0.05);
    const x = this.pressure.x;
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      let c = (i + G) * sx + (j + G) * sy + G;
      let m = (i * ny + j) * nz;
      for (let k = 0; k < nz; k++, c++, m++) {
        const q = x[m];
        p[c] += q;
        if (i && au[c]) u[c] += du[c] * (x[m - ny * nz] - q);
        if (j && av[c]) v[c] += dv[c] * (x[m - nz] - q);
        if (k && aw[c]) w[c] += dw[c] * (x[m - 1] - q);
      }
    }
  }

  /** Energy of the gusts: carried, spread, made by shear, lost in small eddies. */
  private gusts(): void {
    const { nx, ny, nz, sx, sy, u, v, w, k: e, nu, hx, hy, hz, solid, strain, dist } = this;
    const { lMax } = this.o;
    for (let i = G; i < G + nx; i++) for (let j = G; j < G + ny; j++) {
      const [a, b] = [hx[i], hy[j]];
      const [de, dW, dn, ds] = [0.5 * (a + hx[i + 1]), 0.5 * (a + hx[i - 1]), 0.5 * (b + hy[j + 1]), 0.5 * (b + hy[j - 1])];
      const T = a * b;
      for (let k = G, c = i * sx + j * sy + G; k < G + nz; k++, c++) {
        if (solid[c]) continue;
        const h = hz[k];
        const X = b * h;
        const Y = a * h;
        const n0 = nu[c];
        let ap = 0;
        let rhs = 0;
        let an: number;
        if (!solid[c + sx]) { an = (0.5 * (n0 + nu[c + sx]) * X) / de + Math.max(0, -u[c + sx] * X); ap += an; rhs += an * e[c + sx]; }
        if (!solid[c - sx]) { an = (0.5 * (n0 + nu[c - sx]) * X) / dW + Math.max(0, u[c] * X); ap += an; rhs += an * e[c - sx]; }
        if (!solid[c + sy]) { an = (0.5 * (n0 + nu[c + sy]) * Y) / dn + Math.max(0, -v[c + sy] * Y); ap += an; rhs += an * e[c + sy]; }
        if (!solid[c - sy]) { an = (0.5 * (n0 + nu[c - sy]) * Y) / ds + Math.max(0, v[c] * Y); ap += an; rhs += an * e[c - sy]; }
        if (!solid[c + 1]) { an = (0.5 * (n0 + nu[c + 1]) * T) / (0.5 * (h + hz[k + 1])) + Math.max(0, -w[c + 1] * T); ap += an; rhs += an * e[c + 1]; }
        if (!solid[c - 1]) { an = (0.5 * (n0 + nu[c - 1]) * T) / (0.5 * (h + hz[k - 1])) + Math.max(0, w[c] * T); ap += an; rhs += an * e[c - 1]; }
        const vol = T * h;
        const l = Math.min(KAPPA * dist[c], lMax);
        ap += (C1 ** 3 * Math.sqrt(e[c]) * vol) / l;
        rhs += n0 * strain[c] * vol;
        const hold = 0.4 * ap;
        e[c] = Math.max(1e-5, (rhs + hold * e[c]) / (ap + hold));
      }
    }
  }

  step(cycles = 2): void {
    this.across(true);
    this.across(false);
    this.upward();
    this.borders();
    this.project(cycles);
    this.gusts();
    this.eddies();
    this.borders();
  }

  /** Starts from the answer of a coarser box of the same height, with the same levels: far fewer steps are then needed. */
  seed(c: Flow, x: Float64Array, y: Float64Array, cx: Float64Array, cy: Float64Array): void {
    // Where a value of the fine box falls among those of the coarse one: index and share of the next.
    const among = (e: Float64Array, ce: Float64Array, faces: boolean) => Array.from({ length: e.length - (faces ? 0 : 1) }, (_, i) => {
      const at = (l: Float64Array, q: number) => (faces ? l[q] : (l[q] + l[q + 1]) / 2);
      const n = ce.length - (faces ? 1 : 2);
      const v = at(e, i);
      let q = 0;
      while (q < n - 1 && at(ce, q + 1) <= v) q++;
      return [q + G, Math.min(1, Math.max(0, (v - at(ce, q)) / (at(ce, q + 1) - at(ce, q))))] as const;
    });
    const [xm, xf, ym, yf] = [among(x, cx, false), among(x, cx, true), among(y, cy, false), among(y, cy, true)];
    const copy = (to: Float32Array, from: Float32Array, X: typeof xm, Y: typeof ym, open: (n: number) => boolean) => {
      for (let i = 0; i < this.nx; i++) for (let j = 0; j < this.ny; j++) {
        const [[a, s], [b, t]] = [X[i], Y[j]];
        for (let k = G; k < G + this.nz; k++) {
          const n = this.at(i + G, j + G, k);
          if (!open(n)) continue;
          const m = c.at(a, b, k);
          to[n] = (1 - s) * ((1 - t) * from[m] + t * from[m + c.sy]) + s * ((1 - t) * from[m + c.sx] + t * from[m + c.sx + c.sy]);
        }
      }
    };
    copy(this.u, c.u, xf, ym, (n) => this.au[n] === 1 && n >= (G + 1) * this.sx);
    copy(this.v, c.v, xm, yf, (n) => this.av[n] === 1 && n % this.sx >= (G + 1) * this.sy);
    copy(this.w, c.w, xm, ym, (n) => this.aw[n] === 1);
    copy(this.p, c.p, xm, ym, (n) => !this.solid[n]);
    copy(this.k, c.k, xm, ym, (n) => !this.solid[n]);
    for (let n = 0; n < this.k.length; n++) if (!this.solid[n]) this.k[n] = Math.max(1e-5, this.k[n]);
    this.borders();
    this.eddies();
    this.borders();
  }

  /** What is left over in the worst cell, as a share of the air that crosses the box. */
  leak(): { total: number; worst: number } {
    const { nx, ny, nz, sx, sy, u, v, w, hx, hy, hz, solid } = this;
    let [total, worst] = [0, 0];
    for (let i = G; i < G + nx; i++) for (let j = G; j < G + ny; j++) for (let k = G; k < G + nz; k++) {
      const c = i * sx + j * sy + k;
      if (solid[c]) continue;
      const [a, b, h] = [hx[i], hy[j], hz[k]];
      const d = Math.abs((u[c + sx] - u[c]) * b * h + (v[c + sy] - v[c]) * a * h + (w[c + 1] - w[c]) * a * b);
      total += d;
      worst = Math.max(worst, d);
    }
    return { total: total / this.inflowRate, worst: worst / this.inflowRate };
  }
}
