import type { Blend, Mode } from "../math/modes";

export interface Displayed extends Blend {
  readonly dominant: Mode;
}

/**
 * Eases toward the audio's blend so the figure does not flicker when two
 * modes trade places. Locked means frozen: the target is remembered but the
 * display does not move until it is unlocked.
 */
export class BlendTracker {
  private current = new Map<number, number>();
  private target: Blend | null = null;
  private lockedIndex: Mode | null = null;
  private alpha = 0.22;

  setAlpha(alpha: number): void {
    this.alpha = Math.min(1, Math.max(0.01, alpha));
  }

  update(next: Blend | null, table: readonly Mode[], locked: boolean): Displayed | null {
    if (next !== null) this.target = next;

    if (locked && this.lockedIndex !== null) {
      return { indices: [table.indexOf(this.lockedIndex)], weights: [1], dominant: this.lockedIndex };
    }

    const target = this.target;
    if (target === null) return null;

    if (!locked) {
      const keys = new Set<number>([...this.current.keys(), ...target.indices]);
      for (const key of keys) {
        const aim = target.indices.includes(key)
          ? (target.weights[target.indices.indexOf(key)] ?? 0)
          : 0;
        const now = this.current.get(key) ?? 0;
        const eased = now + (aim - now) * this.alpha;
        if (eased > 0.02) this.current.set(key, eased);
        else this.current.delete(key);
      }
      const total = [...this.current.values()].reduce((sum, w) => sum + w, 0);
      if (total > 0) {
        for (const [key, weight] of this.current) this.current.set(key, weight / total);
      }
    }

    if (this.current.size === 0) {
      this.current = new Map(target.indices.map((index, i) => [index, target.weights[i] ?? 0]));
    }

    const entries = [...this.current.entries()].sort((a, b) => b[1] - a[1]);
    const indices = entries.map(([index]) => index);
    const weights = entries.map(([, weight]) => weight);
    const dominant = table[indices[0] ?? 0];
    if (dominant === undefined) return null;
    return { indices, weights, dominant };
  }

  /** Freeze on the current mode, or on a given table index. */
  lock(table: readonly Mode[], index?: number): void {
    const at = index ?? [...this.current.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    this.lockedIndex = at === undefined ? null : (table[at] ?? null);
  }

  unlock(): void {
    this.lockedIndex = null;
  }

  get isLocked(): boolean {
    return this.lockedIndex !== null;
  }

  reset(): void {
    this.current.clear();
    this.target = null;
    this.lockedIndex = null;
  }
}
