import type { ModuleManifest } from '../manifest';
import { plantsRoutes } from './presentation/plantsRoutes';

const manifest: ModuleManifest = {
  prefix: '/plants',
  plugin: () => plantsRoutes,
};

export default manifest;
