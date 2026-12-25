import type { ModuleManifest } from '../manifest';
import { imageRoutes } from './presentation/imageRoutes';

const manifest: ModuleManifest = {
  prefix: '/images',
  plugin: ({ recognition }) =>
    imageRoutes({
      onImageStored: recognition.onImageStored,
      onImageRemoved: recognition.onImageRemoved,
    }),
};

export default manifest;
