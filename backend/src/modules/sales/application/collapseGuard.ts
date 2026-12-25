import { COLLAPSED_RUNS_BEFORE_APPLY, COLLAPSE_MIN_STORED_ITEMS } from './refreshTypes';

export class CollapseGuard {
  private readonly runs = new Map<string, number>();

  reset(key: string): void {
    this.runs.set(key, 0);
  }

  /** Only the first collapsed run in a row is held back. */
  isCollapsed(key: string, stored: number, count: number): boolean {
    if (stored < COLLAPSE_MIN_STORED_ITEMS || count * 2 >= stored) {
      this.reset(key);
      return false;
    }
    const collapsed = (this.runs.get(key) ?? 0) + 1;
    if (collapsed >= COLLAPSED_RUNS_BEFORE_APPLY) {
      this.reset(key);
      return false;
    }
    this.runs.set(key, collapsed);
    return true;
  }
}
