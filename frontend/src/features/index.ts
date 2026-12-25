import type { FeatureManifest } from "@/shared/feature";
import plants from "./plants";
import watering from "./watering";
import substrates from "./substrates";
import components from "./components";
import sales from "./sales";
import admin from "./admin";
import account from "./account";

/** The order here is the order of the tab bar and the side menu. */
export const features: FeatureManifest[] = [
  plants,
  watering,
  substrates,
  components,
  sales,
  admin,
  account,
];
