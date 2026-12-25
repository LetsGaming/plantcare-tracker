import { bug, bugOutline } from "ionicons/icons";
import * as features from "@/features";
import type { FeatureManifest, NavEntry } from "@/shared/feature";
import { isDevelopment } from "@/shared/utils/devMode";

export const debugEntry: NavEntry = {
  tab: "debug",
  label: "tabs.debug",
  order: Number.MAX_SAFE_INTEGER,
  icon: { idle: bugOutline, selected: bug },
};

export const tabDestinations = (): NavEntry[] => [
  ...Object.values<FeatureManifest>(features)
    .flatMap((feature) => feature.nav ?? [])
    .sort((a, b) => a.order - b.order),
  ...(isDevelopment ? [debugEntry] : []),
];
