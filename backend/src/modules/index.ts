import type { ModuleManifest } from './manifest';

/** Registration order. */
export const modules: Array<() => Promise<{ default: ModuleManifest }>> = [
  () => import('./auth/module'),
  () => import('./sales/module'),
  () => import('./plants/module'),
  () => import('./watering/module'),
  () => import('./substrate/module'),
  () => import('./components/module'),
  () => import('./images/module'),
  () => import('./moreInfo/module'),
  () => import('./care/module'),
  () => import('./recognition/module'),
];
