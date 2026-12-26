import { sql, type Kysely } from 'kysely';

export const up = async (db: Kysely<unknown>): Promise<void> => {
  await sql.raw('CREATE INDEX IF NOT EXISTS idx_images_url ON images(image_url)').execute(db);
};

export const down = async (db: Kysely<unknown>): Promise<void> => {
  await sql.raw('DROP INDEX idx_images_url').execute(db);
};
