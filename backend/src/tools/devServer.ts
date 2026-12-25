/** Started by `scripts/dev-up.mjs`. Never reads a `.env` file. */

import { initDatabase, closeDb } from '../core/database/db';
import { buildApp } from '../app';
import { AUTH_RATE_LIMIT, getConfig } from '../core/config';
import { logger } from '../core/logging';
import { createMockMoreInfo, createMockRecognition, createMockSalesSources } from './devMocks';

const { port } = getConfig();
const DEV_SALES_WARM_DELAY_MS = 1000;
let app: Awaited<ReturnType<typeof buildApp>> | undefined;

const shutdown = (): void => {
  const finish = (): void => void closeDb().finally(() => process.exit(0));
  if (app) void app.close().then(finish, finish);
  else finish();
};

// Everyone signs in from one IP in development, so the sign-in limits are lifted.
const authLimits = AUTH_RATE_LIMIT as { -readonly [K in keyof typeof AUTH_RATE_LIMIT]: number };

const start = async (): Promise<void> => {
  authLimits.MAX_PER_ACCOUNT = 10_000;
  authLimits.MAX_PER_ACCOUNT_ANY_IP = 10_000;
  authLimits.MAX_PER_IP = 10_000;
  await initDatabase();
  app = await buildApp({
    sales: { createSources: createMockSalesSources, warmDelayMs: DEV_SALES_WARM_DELAY_MS },
    moreInfo: createMockMoreInfo(),
    recognition: createMockRecognition(),
  });
  await app.listen({ port, host: '::' });
  logger.info(`Dev server with mock sources running on port ${port}`);
};

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

start().catch((err: unknown) => {
  logger.error('Failed to start dev server', { err });
  process.exit(1);
});
