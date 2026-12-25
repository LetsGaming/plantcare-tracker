import type { ModuleManifest } from '../manifest';
import { componentRoutes } from './presentation/componentRoutes';

const manifest: ModuleManifest = {
  prefix: '/components',
  plugin: () => componentRoutes,
};

export default manifest;
