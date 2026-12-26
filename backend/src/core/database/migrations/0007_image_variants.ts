import { sql, type Kysely } from 'kysely';

const STATEMENTS = [
  `ALTER TABLE images ADD COLUMN width INTEGER`,
  `ALTER TABLE images ADD COLUMN height INTEGER`,
  `ALTER TABLE images ADD COLUMN placeholder TEXT`,
  `ALTER TABLE images ADD COLUMN variants INTEGER NOT NULL DEFAULT 0`,
];

export const up = async (db: Kysely<unknown>): Promise<void> => {
  await db.transaction().execute(async (trx) => {
    for (const statement of STATEMENTS) {
      await sql.raw(statement).execute(trx);
    }
  });
};

export const down = async (db: Kysely<unknown>): Promise<void> => {
  await db.transaction().execute(async (trx) => {
    for (const statement of [
      'ALTER TABLE images DROP COLUMN variants',
      'ALTER TABLE images DROP COLUMN placeholder',
      'ALTER TABLE images DROP COLUMN height',
      'ALTER TABLE images DROP COLUMN width',
    ]) {
      await sql.raw(statement).execute(trx);
    }
  });
};
