import { features } from "@/features";
import type { NavEntry } from "@/shared/feature";
import { isDevelopment } from "@/shared/utils/devMode";

export const tabDestinations = (): NavEntry[] => [
  ...features.flatMap((feature) => feature.nav ?? []),
  ...(isDevelopment ? [{ tab: "debug", label: "tabs.debug" } as const] : []),
];
