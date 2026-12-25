import type { ModuleManifest } from './manifest';

/** Every API module, in registration order. A new module adds one line here. */
export const modules: Array<() => Promise<{ default: ModuleManifest }>> = [
  () => import('./auth/module'),
  () => import('./sales/module'),
  () => import('./plants/module'),
  () => import('./watering/module'),
  () => import('./substrate/module'),
  () => import('./components/module'),
  () => import('./images/module'),
  () => import('./moreInfo/module'),
  () => import('./recognition/module'),
];
