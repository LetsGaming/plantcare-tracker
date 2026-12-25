import type { ModuleManifest } from '../manifest';
import { wateringRoutes } from './presentation/wateringRoutes';

const manifest: ModuleManifest = {
  prefix: '/watering',
  plugin: () => wateringRoutes,
};

export default manifest;
