import { sql, type Kysely } from 'kysely';

export const up = async (db: Kysely<unknown>): Promise<void> => {
  await sql.raw('CREATE INDEX IF NOT EXISTS idx_images_url ON images(image_url)').execute(db);
};
