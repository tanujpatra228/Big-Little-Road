/**
 * The F3 benchmark, pure so its timing can be tested: it goes through a list of settings one at a time,
 * gives each a moment to settle (buffers rebuild, shaders compile), then averages the frame rate over a few
 * seconds. The caller applies each setting when told and feeds it the time of every frame.
 */

export interface BenchResult {
  name: string;
  /** Average frames a second over the measured part. */
  fps: number;
  /** Average milliseconds a frame. */
  ms: number;
  frames: number;
}

export interface BenchStep {
  /** Index of the setting to put in place now, if any. */
  apply?: number;
  /** All settings have been measured. */
  finished: boolean;
}

/** A frame is counted as at most this long, so one stall (a shader compile) does not ruin an average. */
export const MAX_COUNTED_FRAME = 0.5;

export class BenchRun {
  readonly results: BenchResult[] = [];
  private index = 0;
  private phase: 'settle' | 'measure' = 'settle';
  private t = 0;
  private frames = 0;
  private sum = 0;
  private started = false;
  private over = false;

  constructor(
    private readonly names: readonly string[],
    private readonly settle = 1.5,
    private readonly measure = 3,
  ) {}

  get finished(): boolean {
    return this.over;
  }

  /** Where it is, for a progress line. */
  get position(): { index: number; total: number; phase: 'settle' | 'measure' | 'done' } {
    return { index: Math.min(this.index, this.names.length), total: this.names.length, phase: this.over ? 'done' : this.phase };
  }

  /** Total time it will take, in seconds. */
  get duration(): number {
    return this.names.length * (this.settle + this.measure);
  }

  /** Call once per frame with the seconds since the last one. */
  frame(dt: number): BenchStep {
    if (this.over) return { finished: true };
    if (this.names.length === 0) {
      this.over = true;
      return { finished: true };
    }
    if (!this.started) {
      this.started = true;
      return { apply: 0, finished: false };
    }
    const d = Math.min(Math.max(dt, 0), MAX_COUNTED_FRAME);
    this.t += d;
    if (this.phase === 'settle') {
      if (this.t >= this.settle) {
        this.phase = 'measure';
        this.t = 0;
        this.frames = 0;
        this.sum = 0;
      }
      return { finished: false };
    }
    this.frames++;
    this.sum += d;
    if (this.t < this.measure) return { finished: false };
    this.results.push({ name: this.names[this.index]!, fps: this.sum > 0 ? this.frames / this.sum : 0, ms: this.frames > 0 ? (this.sum / this.frames) * 1000 : 0, frames: this.frames });
    this.index++;
    if (this.index >= this.names.length) {
      this.over = true;
      return { finished: true };
    }
    this.phase = 'settle';
    this.t = 0;
    return { apply: this.index, finished: false };
  }
}

/** The results as aligned text lines. The first is the baseline, and each later line says how it compares. */
export function benchTable(results: readonly BenchResult[]): string[] {
  const base = results[0];
  const pad = Math.max(0, ...results.map((r) => r.name.length));
  return results.map((r, i) => {
    const change = base && i > 0 && base.ms > 0 ? `${r.ms <= base.ms ? '' : '+'}${Math.round(((r.ms - base.ms) / base.ms) * 100)}%` : '';
    return `${r.name.padEnd(pad)}  ${r.fps.toFixed(0).padStart(3)} fps  ${r.ms.toFixed(1).padStart(5)} ms  ${change}`;
  });
}
