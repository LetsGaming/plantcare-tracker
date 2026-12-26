/** Older rows may hold absolute URLs and Windows separators. */

import { sql, type Kysely } from 'kysely';

const BACKSLASH = String.fromCharCode(92);

export const up = async (db: Kysely<unknown>): Promise<void> => {
  await sql`
    UPDATE images SET image_url = REPLACE(image_url, ${BACKSLASH}, '/')
    WHERE INSTR(image_url, ${BACKSLASH}) > 0
  `.execute(db);
  await sql`
    UPDATE images
    SET image_url = SUBSTR(image_url, INSTR(image_url, '/uploads/'))
    WHERE image_url LIKE 'http%' AND INSTR(image_url, '/uploads/') > 0
  `.execute(db);
};

/** No-op: the old origins and separators were not kept, and the relative paths stay valid. */
export const down = async (): Promise<void> => {};
