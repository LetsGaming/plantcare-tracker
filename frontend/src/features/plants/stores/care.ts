/**
 * The care profile and the links of a plant are separate requests: the profile answers at once, the links
 * wait for other hosts. Both are cached per language and persisted. Failures are not toasted: the care guide
 * shows them inline.
 */

import { toRaw } from "vue";
import { defineStore } from "pinia";
import ApiUtils from "@/shared/utils/apiUtils";
import localizationService from "@/shared/services/general/LocalizationService";
import { coalesced, isStale } from "@/shared/stores/resource";
import type { CareLink, CareProfile, CareSubject } from "@/features/plants/types/care";

const MAX_ENTRIES = 30;

export interface CareEntry {
  /** Undefined until loaded, null when there is no profile. */
  profile?: CareProfile | null;
  profileAt?: number;
  links?: CareLink[];
  linksAt?: number;
}

export const careKey = ({ species, name }: CareSubject): string =>
  `${localizationService.getLocale()}:${JSON.stringify([species, name])}`;

const hasProfile = (entry?: CareEntry): boolean =>
  entry?.profile !== undefined && !isStale(entry.profileAt ?? null);

/** No links is asked again: the server may only have been unable to reach a source. */
const hasLinks = (entry?: CareEntry): boolean =>
  !!entry?.links?.length && !isStale(entry.linksAt ?? null);

/** Keys are in order of use, so the first ones are dropped. */
const newest = (entries: Record<string, CareEntry>): Record<string, CareEntry> =>
  Object.fromEntries(Object.entries(entries).slice(-MAX_ENTRIES));

export const useCareStore = defineStore("care", {
  state: () => ({
    entries: {} as Record<string, CareEntry>,
  }),

  persist: {
    entries: [
      {
        key: "care_data",
        pick: (state) => state.entries,
        timestamp: (state) =>
          Math.max(0, ...Object.values(state.entries).map((e) => e.profileAt ?? e.linksAt ?? 0)) ||
          null,
        dirtyOn: ["loadProfile", "loadLinks", "loadCached"],
        version: (state) => state.entries,
        apply: (state, stored: Record<string, CareEntry>) => {
          state.entries = newest(stored);
        },
      },
    ],
  },

  getters: {
    entryFor:
      (state) =>
      (subject: CareSubject): CareEntry | undefined =>
        state.entries[careKey(subject)],
  },

  actions: {
    commit(key: string, patch: CareEntry): void {
      const { [key]: previous, ...others } = toRaw(this.entries);
      this.entries = newest({ ...others, [key]: { ...previous, ...patch } });
    },

    /** True when a fresh profile is stored for this plant. */
    async loadCached(subject: CareSubject): Promise<boolean> {
      const key = careKey(subject);
      if (Object.keys(this.entries).length === 0) await this.$hydrate();
      if (!hasProfile(this.entries[key])) return false;
      this.commit(key, {});
      return true;
    },

    loadProfile(subject: CareSubject, { force = false }: { force?: boolean } = {}): Promise<void> {
      const key = careKey(subject);
      if (!force && hasProfile(this.entries[key])) return Promise.resolve();
      const params = new URLSearchParams({ ...subject, lang: localizationService.getLocale() });
      return coalesced(this, `profile ${key}`, async (isCurrent) => {
        const profile = await ApiUtils.get<CareProfile | null>(`/care?${params}`);
        if (isCurrent()) this.commit(key, { profile, profileAt: Date.now() });
      });
    },

    loadLinks(subject: CareSubject, { force = false }: { force?: boolean } = {}): Promise<void> {
      const key = careKey(subject);
      if (!force && hasLinks(this.entries[key])) return Promise.resolve();
      const params = new URLSearchParams({ ...subject });
      return coalesced(this, `links ${key}`, async (isCurrent) => {
        const { links } = await ApiUtils.get<{ links: CareLink[] }>(`/care/links?${params}`);
        if (isCurrent()) this.commit(key, { links, linksAt: Date.now() });
      });
    },
  },
});
