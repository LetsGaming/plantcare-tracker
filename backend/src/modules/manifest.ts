import type { FastifyPluginAsync } from 'fastify';
import type { RecognitionContext, RecognitionDeps } from './recognition';
import type { MoreInfoRouterDeps } from './moreInfo/presentation/moreInfoRoutes';
import type { CareRouterDeps } from './care/presentation/careRoutes';
import type { SalesRouterDeps } from './sales/presentation/salesRoutes';

export interface AppDeps {
  sales?: SalesRouterDeps;
  moreInfo?: MoreInfoRouterDeps;
  care?: CareRouterDeps;
  /** null turns recognition off. */
  recognition?: RecognitionDeps;
}

export interface ModuleContext {
  deps: AppDeps;
  recognition: RecognitionContext;
}

export interface ModuleManifest {
  /** Path below the API base path, such as `/plants`. */
  prefix: string;
  plugin: (context: ModuleContext) => FastifyPluginAsync;
}
