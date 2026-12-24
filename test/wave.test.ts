import { describe, expect, it } from 'vitest';
import { CFL_LIMIT, WaveSolver } from '../lib/wave/solver.ts';

/** Max error against the exact standing wave on a cell-centred Neumann grid. */
function standingWaveError(n: number, courant: number): number {
  const sim = new WaveSolver(n);
  sim.courant = courant;
  const h = 1 / n;
  const omega = Math.PI * Math.SQRT2; // c = 1
  const dt = courant * h;
  const exact = (t: number) =>
    Float64Array.from({ length: n * n }, (_, i) =>
      Math.cos(Math.PI * ((i % n) + 0.5) * h) * Math.cos(Math.PI * (Math.floor(i / n) + 0.5) * h) * Math.cos(omega * t));
  sim.load(exact(0), exact(-dt));
  const steps = Math.round(0.5 / dt);
  for (let s = 0; s < steps; s++) sim.step();
  const want = exact(steps * dt);
  return Math.max(...want.map((v, i) => Math.abs(v - sim.u[i])));
}

describe('WaveSolver', () => {
  it('matches the analytic standing wave', () => {
    expect(standingWaveError(64, 0.5)).toBeLessThan(2e-3);
  });

  it('converges at second order', () => {
    const order = Math.log2(standingWaveError(16, 0.5) / standingWaveError(32, 0.5));
    expect(order).toBeGreaterThan(1.7);
    expect(order).toBeLessThan(2.3);
  });

  it('stays bounded below the CFL limit and blows up above it', () => {
    const run = (courant: number) => {
      const sim = new WaveSolver(48);
      sim.courant = courant;
      sim.drop(20, 20, 1, 4);
      for (let i = 0; i < 1500; i++) sim.step();
      return sim.maxAbs();
    };
    expect(run(CFL_LIMIT - 0.01)).toBeLessThan(2);
    expect(run(CFL_LIMIT + 0.03)).toBeGreaterThan(1e6);
  });

  it('conserves energy without damping and loses it through absorbing edges', () => {
    const sim = new WaveSolver(64);
    sim.drop(32, 32, 1, 6);
    sim.step();
    const start = sim.energy();
    for (let i = 0; i < 300; i++) sim.step();
    expect(Math.abs(sim.energy() / start - 1)).toBeLessThan(0.01);
    sim.boundary = 'absorb';
    for (let i = 0; i < 600; i++) sim.step();
    expect(sim.energy()).toBeLessThan(start * 0.2);
  });

  it('keeps walls still', () => {
    const sim = new WaveSolver(32);
    sim.setWall(16, 16, true, 2);
    sim.drop(10, 16, 1, 5);
    for (let i = 0; i < 50; i++) sim.step();
    expect(sim.u[16 * 32 + 16]).toBe(0);
  });
});
