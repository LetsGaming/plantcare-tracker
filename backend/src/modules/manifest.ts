import type { FastifyPluginAsync } from 'fastify';
import type { RecognitionContext, RecognitionDeps } from './recognition';
import type { MoreInfoRouterDeps } from './moreInfo/presentation/moreInfoRoutes';
import type { SalesRouterDeps } from './sales/presentation/salesRoutes';

export interface AppDeps {
  /** Replaces the scraper set of the sales module. */
  sales?: SalesRouterDeps;
  /** Replaces the AI client and link searchers of the more-info module. */
  moreInfo?: MoreInfoRouterDeps;
  /** Replaces the plant image embedder; null turns recognition off. */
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
