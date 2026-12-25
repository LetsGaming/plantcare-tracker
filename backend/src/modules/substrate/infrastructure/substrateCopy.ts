import { sql, type Kysely } from 'kysely';
import type { Database } from '../../../core/database/schema';

/** Id of the copy `userId` owns of `sourceId`, null when there is none. */
export const findOwnCopyIn = async (
  trx: Kysely<Database>,
  sourceId: number,
  userId: number,
): Promise<number | null> => {
  const row = await trx
    .selectFrom('substrates')
    .select('id')
    .where('user_id', '=', userId)
    .where('source_substrate_id', '=', sourceId)
    .orderBy('id')
    .executeTakeFirst();
  return row?.id ?? null;
};

/** Inserts a private copy of a substrate (name and mix, no images) owned by `ownerId`. */
export const cloneSubstrateIn = async (
  trx: Kysely<Database>,
  sourceId: number,
  ownerId: number,
): Promise<number> => {
  const source = await trx
    .selectFrom('substrates')
    .select('name')
    .where('id', '=', sourceId)
    .executeTakeFirstOrThrow();
  const result = await trx
    .insertInto('substrates')
    .values({
      name: source.name,
      user_id: ownerId,
      is_public: 0,
      source_substrate_id: sourceId,
      created_at: sql<number>`strftime('%s','now')`,
    })
    .executeTakeFirstOrThrow();
  const copyId = Number(result.insertId);
  await sql`INSERT INTO substrate_components (substrate_id, component_id, parts)
    SELECT ${copyId}, component_id, parts FROM substrate_components WHERE substrate_id = ${sourceId}`.execute(
    trx,
  );
  return copyId;
};
