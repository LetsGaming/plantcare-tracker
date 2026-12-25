/**
 * modules/components/application/ComponentUseCases.ts
 *
 * Use cases for the (admin-managed) substrate component catalogue: validation and the
 * create/update read-back.
 */

import { z } from 'zod';
import type {
  ComponentRepository,
  ComponentDetail,
  ComponentListItem,
  ComponentPageQuery,
  ComponentUsage,
  FinenessLevel,
} from '../domain/Component';
import type { Page } from '../../../core/pagination';
import { NotFoundError, InternalError } from '../../../core/errors';
import { parseOrThrow } from '../../../core/validation';
import { NAME_MAX_LENGTH } from '../../../core/config/constants';
import type { EntityImageCleanup } from '../../images/domain/Image';

// ── Input schemas (Zod) ───────────────────────────────────────────────────────

export const CreateComponentSchema = z.object({
  name: z.string().min(1, 'Name is required').max(NAME_MAX_LENGTH),
  fineness: z.coerce.number().int().positive('Fineness must be a valid integer'),
});

export const UpdateComponentSchema = z
  .object({
    name: z.string().min(1).max(NAME_MAX_LENGTH).optional(),
    fineness: z.coerce.number().int().positive().optional(),
  })
  .refine((d) => d.name !== undefined || d.fineness !== undefined, {
    message: 'At least one of name or fineness must be provided for update',
  });

// ── Use Cases ─────────────────────────────────────────────────────────────────

export interface ComponentListResult {
  page: Page<ComponentListItem>;
  /** Present on the first page only. */
  total?: number;
}

export const FINENESS_LEVELS_TTL_MS = 3_600_000;

export const componentUseCases = (
  repo: ComponentRepository,
  images: EntityImageCleanup,
  now: () => number = Date.now,
) => {
  let levelCache: { levels: FinenessLevel[]; expiresAt: number } | null = null;

  const readBack = async (id: number): Promise<ComponentDetail> => {
    const component = await repo.findById(id);
    if (!component) throw new NotFoundError('Component');
    return component;
  };

  return {
    list: async (query: ComponentPageQuery, sort: string): Promise<ComponentListResult> => {
      const page = await repo.findPage(query, sort);
      if (query.cursor) return { page };
      return { page, total: await repo.count(query.q) };
    },

    /** The levels are seeded lookup data, so they are kept in memory for an hour. */
    finenessLevels: async (): Promise<FinenessLevel[]> => {
      const time = now();
      if (levelCache && levelCache.expiresAt > time) return levelCache.levels;
      const levels = await repo.findFinenessLevels();
      levelCache = { levels, expiresAt: time + FINENESS_LEVELS_TTL_MS };
      return levels;
    },

    get: readBack,

    usage: async (id: number): Promise<ComponentUsage> => {
      await readBack(id);
      return { substrate_count: await repo.countSubstratesUsing(id) };
    },

    create: async (input: unknown): Promise<ComponentDetail> => {
      const data = parseOrThrow(CreateComponentSchema, input, 'Invalid component data');
      const id = await repo.create(data.name, data.fineness);
      const component = await repo.findById(id);
      if (!component) throw new InternalError('Created component could not be read back');
      return component;
    },

    update: async (id: number, input: unknown): Promise<ComponentDetail> => {
      const data = parseOrThrow(UpdateComponentSchema, input, 'Invalid component data');
      if (!(await repo.update(id, data))) throw new NotFoundError('Component');
      return readBack(id);
    },

    remove: async (id: number): Promise<void> => {
      if (!(await repo.delete(id))) throw new NotFoundError('Component');
      await images.removeAll('component', id);
    },
  };
};
