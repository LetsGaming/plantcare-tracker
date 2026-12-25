/**
 * Seeds a running dev backend through its real HTTP API, so derived state (ownership, image
 * pipeline, health rows) is produced by the application itself.
 *
 * To cover a new feature: add `steps/NN-name.mjs` with a default export `{ name, run(ctx) }`.
 * Steps run in file name order and hand ids to later steps through `ctx.state`. Keep a step's data
 * in the step file; a new screen without seeded data is untested by every later dev-up.
 */
import { readdir } from "node:fs/promises";

const STEPS_DIR = new URL("./steps/", import.meta.url);
const STEP_FILE = /^\d{2}-.*\.mjs$/;

export const runSeed = async (ctx) => {
  const files = (await readdir(STEPS_DIR)).filter((name) => STEP_FILE.test(name)).sort();
  for (const file of files) {
    const { default: step } = await import(new URL(file, STEPS_DIR).href);
    ctx.log(`seeding ${step.name}`);
    await step.run(ctx);
  }
};
