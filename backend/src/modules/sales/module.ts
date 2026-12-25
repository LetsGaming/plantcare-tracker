import type { ModuleManifest } from '../manifest';
import { salesRoutes } from './presentation/salesRoutes';

const manifest: ModuleManifest = {
  prefix: '/sales',
  plugin: ({ deps }) => salesRoutes(deps.sales),
};

export default manifest;
