import type { Kysely } from 'kysely';
import type { Database } from '../../../core/database/schema';
import type { ComponentInput } from '../domain/Substrate';

const roundParts = (parts: number): number => Math.round(parts * 100) / 100;

export const insertMix = async (
  trx: Kysely<Database>,
  substrateId: number,
  components: ComponentInput[],
): Promise<void> => {
  for (const { componentId, parts } of components) {
    await trx
      .insertInto('substrate_components')
      .values({ substrate_id: substrateId, component_id: componentId, parts: roundParts(parts) })
      .onConflict((oc) =>
        oc.columns(['substrate_id', 'component_id']).doUpdateSet({
          parts: (eb) => eb.ref('excluded.parts'),
        }),
      )
      .execute();
  }
};

export const replaceMix = async (
  trx: Kysely<Database>,
  substrateId: number,
  components: ComponentInput[],
): Promise<void> => {
  let removal = trx.deleteFrom('substrate_components').where('substrate_id', '=', substrateId);
  if (components.length) {
    removal = removal.where(
      'component_id',
      'not in',
      components.map((c) => c.componentId),
    );
  }
  await removal.execute();
  await insertMix(trx, substrateId, components);
};
