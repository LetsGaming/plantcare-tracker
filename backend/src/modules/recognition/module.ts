import type { ModuleManifest } from '../manifest';
import { recognitionRoutes } from './presentation/recognitionRoutes';

const manifest: ModuleManifest = {
  prefix: '/recognition',
  plugin: ({ recognition }) => recognitionRoutes(recognition),
};

export default manifest;
