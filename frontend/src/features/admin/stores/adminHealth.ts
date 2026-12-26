/** Always read live, so nothing is persisted. */

import { defineStore } from "pinia";
import ApiUtils from "@/shared/utils/apiUtils";
import SourceHealthMapper from "@/features/admin/mapping/SourceHealthMapping";
import {
  handleRequest,
  showRequestFailure,
  withoutErrorToasts,
} from "@/shared/utils/requestFeedback";

const HEALTH_ENDPOINT = "/sales/health";
const RESOURCE_NAME = "admin.scrapers.title";
const ACTION_FAILED_KEY = "error.action_failed";

export type RecheckOutcome = "recovered" | "ok" | "still_failing" | "now_failing" | "degraded";

export interface RecheckResult {
  outcome: RecheckOutcome;
  checkedAt: number;
}

export const describeOutcome = (
  before: SourceStatus | undefined,
  after: SourceStatus,
): RecheckOutcome => {
  if (after === "failing") return before === "failing" ? "still_failing" : "now_failing";
  if (after === "degraded") return "degraded";
  return before === "failing" || before === "degraded" ? "recovered" : "ok";
};

/** A check this client is waiting for. */
interface PendingCheck {
  before?: SourceStatus;
  /** False until the server answered: a list requested earlier cannot tell that the check ended. */
  accepted: boolean;
}

export const useAdminHealthStore = defineStore("adminHealth", {
  state: () => ({
    sources: [] as SourceHealth[],
    loaded: false,
    pending: {} as Record<string, PendingCheck>,
    batchKeys: null as string[] | null,
    results: {} as Record<string, RecheckResult>,
  }),

  getters: {
    needingAttention: (state): number =>
      state.sources.filter((s) => s.status === "failing" || s.status === "degraded").length,
    hasFailing: (state): boolean => state.sources.some((s) => s.status === "failing"),
    checkable: (state): SourceHealth[] => state.sources.filter((s) => s.kind === "sales"),
    anyChecking: (state): boolean => state.sources.some((s) => s.checking),
    busy: (state): boolean => state.batchKeys !== null || state.sources.some((s) => s.checking),
    batch: (state): { done: number; total: number } | null =>
      state.batchKeys && {
        done: state.batchKeys.filter((key) => !(key in state.pending)).length,
        total: state.batchKeys.length,
      },
  },

  actions: {
    async load(): Promise<void> {
      const request = () => ApiUtils.get<APISourceHealth[]>(HEALTH_ENDPOINT);
      const settleable = Object.keys(this.pending).filter((key) => this.pending[key].accepted);
      const rows = this.loaded
        ? await withoutErrorToasts(request)
        : await handleRequest(request(), RESOURCE_NAME);
      this.sources = SourceHealthMapper.convertToSourceHealth(rows);
      this.loaded = true;
      for (const source of this.sources) {
        const pending = this.pending[source.key];
        if (source.checking) {
          this.pending[source.key] = pending ?? { before: source.status, accepted: true };
        } else if (pending && settleable.includes(source.key)) {
          this.finishCheck(source);
        } else if (pending) {
          source.checking = true;
        }
      }
      this.endBatchWhenDone();
    },

    /** Starts the check only: a later `load` reports how it ended. */
    async recheck(key: string): Promise<void> {
      this.expectCheck(key);
      try {
        await this.startCheck(key);
      } catch (error) {
        showRequestFailure(error, RESOURCE_NAME, ACTION_FAILED_KEY);
        throw error;
      }
    },

    async recheckAll(): Promise<number> {
      const keys = this.checkable.map((source) => source.key);
      this.batchKeys = keys;
      keys.forEach((key) => this.expectCheck(key));
      let failed = 0;
      for (const key of keys) {
        try {
          await this.startCheck(key);
        } catch (error) {
          failed += 1;
          if (failed === 1) showRequestFailure(error, RESOURCE_NAME, ACTION_FAILED_KEY);
        }
      }
      this.endBatchWhenDone();
      return failed;
    },

    expectCheck(key: string): void {
      const source = this.sources.find((candidate) => candidate.key === key);
      this.pending[key] = { before: source?.status, accepted: false };
      delete this.results[key];
      if (source) source.checking = true;
    },

    async startCheck(key: string): Promise<void> {
      try {
        await withoutErrorToasts(() =>
          ApiUtils.post<undefined, APICheckAccepted>(
            `${HEALTH_ENDPOINT}/${encodeURIComponent(key)}/check`,
          ),
        );
        if (this.pending[key]) this.pending[key].accepted = true;
      } catch (error) {
        delete this.pending[key];
        const source = this.sources.find((candidate) => candidate.key === key);
        if (source) source.checking = false;
        throw error;
      }
    },

    finishCheck(source: SourceHealth): void {
      this.results[source.key] = {
        outcome: describeOutcome(this.pending[source.key].before, source.status),
        checkedAt: Date.now(),
      };
      delete this.pending[source.key];
    },

    endBatchWhenDone(): void {
      if (this.batchKeys?.every((key) => !(key in this.pending))) this.batchKeys = null;
    },
  },
});
