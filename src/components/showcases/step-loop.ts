/**
 * The clock behind a demo that plays by itself: named steps, one after another,
 * round and round. A canvas reads `step` and `progress` every frame; React reads
 * the snapshot, which changes once a step.
 */
export interface Snapshot<S> {
  step: S;
  paused: boolean;
}

export class StepLoop<S extends { seconds: number }> {
  /** Seconds into the current step */
  at = 0;

  private position = 0;
  private paused = false;
  private listeners = new Set<() => void>();
  private snapshot: Snapshot<S>;

  constructor(
    private steps: S[],
    /** Called with each step as it ends */
    private onEnd?: (step: S) => void,
  ) {
    this.snapshot = { step: this.step, paused: false };
  }

  get step(): S {
    return this.steps[this.position];
  }

  /** How far through the current step, 0 to 1 */
  get progress(): number {
    return Math.min(1, this.at / this.step.seconds);
  }

  tick(seconds: number) {
    if (this.paused) return;
    this.at += seconds;
    if (this.at < this.step.seconds) return;
    this.at -= this.step.seconds;
    this.onEnd?.(this.step);
    this.position = (this.position + 1) % this.steps.length;
    this.emit();
  }

  togglePause = () => {
    this.paused = !this.paused;
    this.emit();
  };

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = () => this.snapshot;

  private emit() {
    this.snapshot = { step: this.step, paused: this.paused };
    for (const listener of this.listeners) listener();
  }
}
