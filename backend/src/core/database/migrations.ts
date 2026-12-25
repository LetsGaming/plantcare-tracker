/**
 * Migrations are the NNNN_name files of ./migrations, applied in name order. The file
 * name is the history entry, so an applied file is never renamed.
 */

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { FileMigrationProvider } from 'kysely/migration';

const MIGRATION_FILE = /^\d{4}_/;

export const migrationProvider = new FileMigrationProvider({
  fs: {
    readdir: async (folder) => (await fs.readdir(folder)).filter((f) => MIGRATION_FILE.test(f)),
  },
  path,
  migrationFolder: path.join(__dirname, 'migrations'),
  // Relative on purpose: Kysely's native import() of the absolute path fails on Windows drive
  // letters, and a file URL would break the require() this compiles to.
  import: (file) => import(/* @vite-ignore */ `./migrations/${path.parse(file).name}`),
  onFileIgnored: (file, reason) => {
    if (reason === 'NotMigration') throw new Error(`Migration ${file} exports no up()`);
  },
});
