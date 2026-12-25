/**
 * modules/plants/application/PlantUseCases.ts
 *
 * All plant use cases in one file (small enough to not split). Create and update return the
 * full, freshly-read Plant so that the controller has nothing to orchestrate.
 */

import { z } from 'zod';
import type {
  Plant,
  PlantListPage,
  PlantListQuery,
  PlantRepository,
  PlantScope,
} from '../domain/Plant';
import type { EntityImageCleanup } from '../../images/domain/Image';
import { NotFoundError, InternalError } from '../../../core/errors';
import { emptyPage } from '../../../core/pagination';
import { TzOffsetField, parseOrThrow } from '../../../core/validation';
import { NAME_MAX_LENGTH } from '../../../core/config/constants';

// ── Input schemas (Zod) ───────────────────────────────────────────────────────

export const CreatePlantSchema = z.object({
  name: z.string().min(1, 'Name is required').max(NAME_MAX_LENGTH),
  species: z.string().max(NAME_MAX_LENGTH).nullable().optional(),
  substrateId: z
    .number()
    .int()
    .positive('substrateId must be a positive integer')
    .nullable()
    .optional(),
  isPublic: z.boolean().default(false),
  tz_offset: TzOffsetField,
});

/** An empty or null species and a null substrateId clear the field. */
export const UpdatePlantSchema = z
  .object({
    name: z.string().min(1).max(NAME_MAX_LENGTH).optional(),
    species: z.string().max(NAME_MAX_LENGTH).nullable().optional(),
    substrateId: z.number().int().positive().nullable().optional(),
    isPublic: z.boolean().optional(),
    tz_offset: TzOffsetField,
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.species !== undefined ||
      data.substrateId !== undefined ||
      data.isPublic !== undefined,
    { message: 'At least one field must be provided for update' },
  );

// ── Use Cases ─────────────────────────────────────────────────────────────────

export const plantUseCases = (
  repo: PlantRepository,
  images: EntityImageCleanup,
  onDeleted?: (ownerUserId: number) => void,
) => {
  const readBack = async (id: number, userId: number, tz: number): Promise<Plant> => {
    const plant = await repo.findById(id, userId, tz);
    if (!plant) throw new NotFoundError('Plant');
    return plant;
  };

  return {
    /** `viewerId` is null for anyone without plants of their own (anonymous and guest sessions). */
    list: async (
      scope: PlantScope,
      query: PlantListQuery,
      viewerId: number | null,
      tz: number,
    ): Promise<PlantListPage> => {
      if (scope === 'public') return repo.listPublic(query);
      if (viewerId === null) return emptyPage(query.cursor);
      return repo.listMine(viewerId, query, tz);
    },

    get: async (id: number, userId: number | null, tz: number): Promise<Plant> => {
      const plant = await repo.findById(id, userId, tz);
      // A private plant answers exactly like a missing one, so ids cannot be probed.
      if (!plant || !plant.isVisibleTo(userId)) throw new NotFoundError('Plant');
      return plant;
    },

    create: async (input: unknown, userId: number, tz: number): Promise<Plant> => {
      const data = parseOrThrow(CreatePlantSchema, input, 'Invalid plant data');
      const plantId = await repo.create({ ...data, userId });
      // Read back the full resource so the client receives the same shape a GET would produce.
      const plant = await repo.findById(plantId, userId, tz);
      // The inserted row has vanished: a data-layer fault, hence 500 rather than 404.
      if (!plant) throw new InternalError('Created plant could not be read back');
      return plant;
    },

    update: async (id: number, userId: number, input: unknown, tz: number): Promise<Plant> => {
      const data = parseOrThrow(UpdatePlantSchema, input, 'Invalid update data');
      const current = await repo.findOwnership(id);
      if (!current || current.userId !== userId) throw new NotFoundError('Plant');
      if (!(await repo.update(id, userId, data))) throw new NotFoundError('Plant');
      return readBack(id, userId, tz);
    },

    remove: async (id: number, userId: number): Promise<void> => {
      if (!(await repo.delete(id, userId))) throw new NotFoundError('Plant');
      await images.removeAll('plant', id);
      onDeleted?.(userId);
    },
  };
};
