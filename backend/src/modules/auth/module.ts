import type { ModuleManifest } from '../manifest';
import { authRoutes } from './presentation/authRoutes';

const manifest: ModuleManifest = {
  prefix: '/auth',
  plugin: () => authRoutes,
};

export default manifest;
