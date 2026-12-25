import { createPinia, type Pinia, type Store } from "pinia";
import { l2Persistence } from "./persistence";

const liveStores = new Set<Store>();

export const createAppPinia = (): Pinia => {
  const pinia = createPinia();
  pinia.use(l2Persistence);
  pinia.use(({ store }) => {
    liveStores.add(store);
  });
  return pinia;
};

export const resetAllStores = (): void => {
  for (const store of liveStores) store.$reset();
};

export const pinia = createAppPinia();
