import { sql, type Kysely } from 'kysely';

interface CrossOwnerUse {
  user_id: number;
  substrate_id: number;
  name: string;
}

export const up = async (db: Kysely<unknown>): Promise<void> => {
  await db.transaction().execute(async (trx) => {
    await sql
      .raw(
        'ALTER TABLE substrates ADD COLUMN source_substrate_id INTEGER REFERENCES substrates(id) ON DELETE SET NULL',
      )
      .execute(trx);
    await sql
      .raw('CREATE INDEX idx_substrates_user_source ON substrates(user_id, source_substrate_id)')
      .execute(trx);

    const uses = await sql<CrossOwnerUse>`
      SELECT DISTINCT p.user_id AS user_id, p.substrate_id AS substrate_id, s.name AS name
      FROM plants p
      JOIN substrates s ON s.id = p.substrate_id
      WHERE s.user_id <> p.user_id
    `.execute(trx);

    for (const use of uses.rows) {
      const inserted = await sql<{ id: number }>`
        INSERT INTO substrates (name, user_id, is_public, source_substrate_id)
        VALUES (${use.name}, ${use.user_id}, 0, ${use.substrate_id})
        RETURNING id
      `.execute(trx);
      const copyId = inserted.rows[0].id;
      await sql`
        INSERT INTO substrate_components (substrate_id, component_id, parts)
        SELECT ${copyId}, component_id, parts FROM substrate_components WHERE substrate_id = ${use.substrate_id}
      `.execute(trx);
      await sql`
        UPDATE plants SET substrate_id = ${copyId}
        WHERE user_id = ${use.user_id} AND substrate_id = ${use.substrate_id}
      `.execute(trx);
    }

    const left = await sql<{ n: number }>`
      SELECT COUNT(*) AS n FROM plants p
      JOIN substrates s ON s.id = p.substrate_id
      WHERE s.user_id <> p.user_id
    `.execute(trx);
    if (left.rows[0].n !== 0) {
      throw new Error(
        `Migration 0011 left ${left.rows[0].n} plants on a substrate of another user`,
      );
    }
  });
};

/** The private copies stay: their owners may have changed them since. Only the source link goes. */
export const down = async (db: Kysely<unknown>): Promise<void> => {
  await db.transaction().execute(async (trx) => {
    for (const statement of [
      'DROP INDEX idx_substrates_user_source',
      'ALTER TABLE substrates DROP COLUMN source_substrate_id',
    ]) {
      await sql.raw(statement).execute(trx);
    }
  });
};
