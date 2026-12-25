import type { ModuleManifest } from '../manifest';
import { substrateRoutes } from './presentation/substrateRoutes';

const manifest: ModuleManifest = {
  prefix: '/substrates',
  plugin: () => substrateRoutes,
};

export default manifest;
