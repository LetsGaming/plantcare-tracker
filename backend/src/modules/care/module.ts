import type { ModuleManifest } from '../manifest';
import { careRoutes } from './presentation/careRoutes';

const manifest: ModuleManifest = {
  prefix: '/care',
  plugin: ({ deps }) => careRoutes(deps.care),
};

export default manifest;
