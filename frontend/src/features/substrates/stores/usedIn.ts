import ApiUtils from "@/shared/utils/apiUtils";
import localizationService from "@/shared/services/general/LocalizationService";
import { compareText } from "@/shared/utils/intlCache";
import { handleRequest } from "@/shared/utils/requestFeedback";
import {
  collectPages,
  pageSearchParams,
  type ApiPage,
  type PageParams,
} from "@/shared/stores/paged";
import type { ListScope } from "@/shared/stores/scopedLists";

export const BASE_ENDPOINT = "/substrates";
export const RESOURCE_KEY = "substrate.title";
const USED_IN_PAGE_SIZE = 100;

/** A substrate that uses a component, as the "Used in" list shows it. */
export interface UsedInSubstrate {
  readonly id: number;
  readonly name: string;
  readonly isPublic: boolean;
}

/** One scope of the substrates visible to the viewer that contain a component, all pages. */
const fetchUsedInScope = async (
  componentId: number,
  scope: ListScope,
): Promise<UsedInSubstrate[]> => {
  const collected = await collectPages<APISubstrateListItem, ApiPage<APISubstrateListItem>>(
    (cursor) => {
      const params: PageParams = {
        limit: USED_IN_PAGE_SIZE,
        cursor,
        q: "",
        sort: "name",
        conditional: false,
      };
      return handleRequest(
        ApiUtils.get<ApiPage<APISubstrateListItem>>(
          `${BASE_ENDPOINT}?${pageSearchParams(params, { scope, component_id: componentId })}`,
        ),
        RESOURCE_KEY,
      );
    },
  );
  return (collected?.items ?? []).map((item) => ({
    id: item.id,
    name: item.name,
    isPublic: item.is_public,
  }));
};

/** Substrates of the viewer (own and public, deduplicated, name order) that contain a component. */
export const fetchUsedIn = async (
  componentId: number,
  guest: boolean,
): Promise<readonly UsedInSubstrate[]> => {
  const [mine, shared] = await Promise.all([
    guest ? Promise.resolve([]) : fetchUsedInScope(componentId, "mine"),
    fetchUsedInScope(componentId, "public"),
  ]);
  const unique = new Map<number, UsedInSubstrate>();
  for (const substrate of [...mine, ...shared]) {
    unique.set(substrate.id, Object.freeze(substrate));
  }
  const compare = compareText(localizationService.getLocale());
  const sorted = [...unique.values()].sort((a, b) => compare(a.name, b.name) || a.id - b.id);
  return Object.freeze(sorted);
};
