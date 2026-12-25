import type { Kysely } from 'kysely';
import type { Database } from '../../../core/database/schema';
import { NotFoundError } from '../../../core/errors';
import {
  cloneSubstrateIn,
  findOwnCopyIn,
} from '../../substrate/infrastructure/SQLiteSubstrateRepository';

/**
 * Someone else's public substrate resolves to a private copy. A missing one and a private one
 * answer the same 404, so ids cannot be probed.
 */
export const resolveSubstrateFor = async (
  trx: Kysely<Database>,
  substrateId: number,
  userId: number,
): Promise<number> => {
  const found = await trx
    .selectFrom('substrates')
    .select(['user_id', 'is_public'])
    .where('id', '=', substrateId)
    .executeTakeFirst();
  if (!found) throw new NotFoundError('Substrate');
  if (found.user_id === userId) return substrateId;
  if (found.is_public !== 1) throw new NotFoundError('Substrate');
  return (
    (await findOwnCopyIn(trx, substrateId, userId)) ?? cloneSubstrateIn(trx, substrateId, userId)
  );
};
