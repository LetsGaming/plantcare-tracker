import { COLLAPSED_RUNS_BEFORE_APPLY, COLLAPSE_MIN_STORED_ITEMS } from './refreshTypes';

/** Holds back a scan that returned far fewer items than are stored. */
export class CollapseGuard {
  private readonly runs = new Map<string, number>();

  reset(key: string): void {
    this.runs.set(key, 0);
  }

  /** True for the first collapsed run in a row; the next one is accepted as the new normal. */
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
