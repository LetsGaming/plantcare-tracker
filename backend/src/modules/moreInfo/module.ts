import type { ModuleManifest } from '../manifest';
import { moreInfoRoutes } from './presentation/moreInfoRoutes';

const manifest: ModuleManifest = {
  prefix: '/more-info',
  plugin: ({ deps }) => moreInfoRoutes(deps.moreInfo),
};

export default manifest;
