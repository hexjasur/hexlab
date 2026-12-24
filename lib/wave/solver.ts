/**
 * Explicit leapfrog scheme for the 2D wave equation u_tt = c² (u_xx + u_yy)
 * on a square grid. `courant` is c·dt/h; the scheme is stable up to 1/√2.
 */
export const CFL_LIMIT = Math.SQRT1_2;

export type Boundary = 'reflect' | 'absorb';

export class WaveSolver {
  readonly n: number;
  u: Float32Array;
  private prev: Float32Array;
  private next: Float32Array;
  readonly walls: Uint8Array;
  private readonly sponge: Float32Array;
  courant = 0.5;
  damping = 0;
  boundary: Boundary = 'reflect';

  constructor(n: number) {
    this.n = n;
    this.u = new Float32Array(n * n);
    this.prev = new Float32Array(n * n);
    this.next = new Float32Array(n * n);
    this.walls = new Uint8Array(n * n);
    this.sponge = new Float32Array(n * n);
    const width = Math.max(1, Math.floor(n / 8));
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const depth = Math.max(0, width - Math.min(x, y, n - 1 - x, n - 1 - y)) / width;
        this.sponge[y * n + x] = 0.15 * depth * depth;
      }
    }
  }

  step(): void {
    const { n, u, prev, next, walls, sponge } = this;
    const c2 = this.courant * this.courant;
    const absorb = this.boundary === 'absorb';
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const i = y * n + x;
        if (walls[i]) {
          next[i] = 0;
          continue;
        }
        const here = u[i];
        // Mirrored neighbours at the edges give a reflecting (Neumann) border.
        const lap =
          (x > 0 ? u[i - 1] : here) +
          (x < n - 1 ? u[i + 1] : here) +
          (y > 0 ? u[i - n] : here) +
          (y < n - 1 ? u[i + n] : here) -
          4 * here;
        const loss = this.damping + (absorb ? sponge[i] : 0);
        next[i] = here + (1 - loss) * (here - prev[i]) + c2 * lap;
      }
    }
    this.prev = u;
    this.u = next;
    this.next = prev;
  }

  /** Smooth bump at rest, centred on grid cell (cx, cy). */
  drop(cx: number, cy: number, amplitude = 1, radius = 5): void {
    const { n } = this;
    for (let y = Math.max(0, cy - radius); y <= Math.min(n - 1, cy + radius); y++) {
      for (let x = Math.max(0, cx - radius); x <= Math.min(n - 1, cx + radius); x++) {
        const d = Math.hypot(x - cx, y - cy) / radius;
        const i = y * n + x;
        if (d >= 1 || this.walls[i]) continue;
        const bump = amplitude * 0.5 * (1 + Math.cos(Math.PI * d));
        this.u[i] += bump;
        this.prev[i] += bump;
      }
    }
  }

  /** Force a cell to a value, e.g. for an oscillating source. */
  drive(x: number, y: number, value: number): void {
    const i = y * this.n + x;
    if (!this.walls[i]) this.u[i] = value;
  }

  /** Set the initial state directly (used by tests). */
  load(u: ArrayLike<number>, prev: ArrayLike<number>): void {
    this.u.set(u);
    this.prev.set(prev);
  }

  setWall(cx: number, cy: number, solid: boolean, radius = 1): void {
    const { n } = this;
    for (let y = Math.max(0, cy - radius); y <= Math.min(n - 1, cy + radius); y++) {
      for (let x = Math.max(0, cx - radius); x <= Math.min(n - 1, cx + radius); x++) {
        const i = y * n + x;
        this.walls[i] = solid ? 1 : 0;
        if (solid) this.u[i] = this.prev[i] = 0;
      }
    }
  }

  reset(): void {
    this.u.fill(0);
    this.prev.fill(0);
    this.next.fill(0);
    this.walls.fill(0);
  }

  maxAbs(): number {
    let max = 0;
    for (const v of this.u) {
      if (!Number.isFinite(v)) return Infinity;
      max = Math.max(max, Math.abs(v));
    }
    return max;
  }

  /** Discrete energy that leapfrog conserves exactly (no walls or damping). */
  energy(): number {
    const { n, u, prev } = this;
    const c2 = this.courant * this.courant;
    let e = 0;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const i = y * n + x;
        const v = u[i] - prev[i];
        e += v * v;
        if (x < n - 1) e += c2 * (u[i + 1] - u[i]) * (prev[i + 1] - prev[i]);
        if (y < n - 1) e += c2 * (u[i + n] - u[i]) * (prev[i + n] - prev[i]);
      }
    }
    return e / 2;
  }
}
