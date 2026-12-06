/**
 * modules/images/application/UploadAccess.ts
 *
 * Decides whether a request may read an uploaded file. Public entities
 * (components always, plants and substrates when flagged public) are open.
 * Private ones need a signature issued to their owner. Every other case,
 * including an unknown file, is "not found" so nothing is revealed.
 */

import { verifyUploadSignature, type UploadSignatureParams } from '../../../core/auth';
import type { EntityType, ImageEntityLookup } from '../domain/Image';
import type { StoredImageIndex } from '../domain/StoredImageIndex';

export type UploadAccessResult = 'public' | 'private' | 'denied';

const VARIANT_SUFFIX = /-(?:160|480)(\.[A-Za-z0-9]+)$/;

export class UploadAccess {
  constructor(
    private readonly index: StoredImageIndex,
    private readonly entities: ImageEntityLookup,
  ) {}

  async resolve(
    entityType: EntityType,
    filename: string,
    signature: UploadSignatureParams,
  ): Promise<UploadAccessResult> {
    const requested = `/uploads/${entityType}/${filename}`;
    const owner =
      (await this.index.findByPath(requested)) ??
      (VARIANT_SUFFIX.test(requested)
        ? await this.index.findByPath(requested.replace(VARIANT_SUFFIX, '$1'))
        : null);
    if (!owner || owner.entityType !== entityType) return 'denied';

    const entity = await this.entities.find(owner.entityType, owner.entityId);
    if (!entity) return 'denied';
    if (entity.isPublic) return 'public';

    const viewerId = verifyUploadSignature(requested, signature);
    return viewerId !== null && viewerId === entity.ownerId ? 'private' : 'denied';
  }
}
