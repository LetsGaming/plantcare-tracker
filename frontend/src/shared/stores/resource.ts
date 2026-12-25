import Utils from "@/shared/utils/utils";
import { epoch } from "@/shared/utils/epoch";

export { epoch, requestScope, type RequestScope } from "@/shared/utils/epoch";

export type ResourceStatus = "idle" | "loading" | "ready" | "error";

export const resourceState = () => ({
  status: "idle" as ResourceStatus,
  fetchedAt: null as number | null,
});

export const isStale = (fetchedAt: number | null): boolean =>
  fetchedAt === null || Utils.isCacheExpired(fetchedAt);

interface Running {
  promise: Promise<void>;
  epoch: number;
}

const inflight = new WeakMap<object, Map<string, Running>>();

/**
 * `isCurrent` turns false once the session ends; `work` must check it before committing. Stale work is
 * never shared with callers of a newer session.
 */
export const coalesced = (
  owner: object,
  key: string,
  work: (isCurrent: () => boolean) => Promise<void>,
): Promise<void> => {
  let byKey = inflight.get(owner);
  if (!byKey) inflight.set(owner, (byKey = new Map()));
  const running = byKey.get(key);
  if (running && !epoch.isStale(running.epoch)) return running.promise;

  const captured = epoch.current();
  const isCurrent = () => !epoch.isStale(captured);
  const entry: Running = {
    epoch: captured,
    promise: new Promise<void>((resolve) => resolve(work(isCurrent)))
      .catch((error) => {
        if (isCurrent()) throw error;
      })
      .finally(() => {
        if (byKey.get(key) === entry) byKey.delete(key);
      }),
  };
  byKey.set(key, entry);
  return entry.promise;
};
