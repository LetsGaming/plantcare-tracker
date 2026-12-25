import type { ImageDTO } from '../../images/domain/imageDto';
import type { Cursor } from '../../../core/pagination';

export interface ComponentRef {
  component_id: number;
  component_name: string;
  component_fineness: string;
  component_parts: number;
}

export interface ComponentInput {
  componentId: number;
  parts: number;
}

export interface SubstrateData {
  substrate_id: number;
  substrate_user_id: number;
  substrate_name: string;
  is_public: boolean;
  source_substrate_id: number | null;
  substrate_created_at: number; // Unix epoch milliseconds
  cover: ImageDTO | null;
  /** Oldest first. */
  images: ImageDTO[];
  components: ComponentRef[];
}

export interface SubstrateListItem {
  id: number;
  name: string;
  user_id: number;
  is_public: boolean;
  source_substrate_id: number | null;
  created_at: number; // Unix epoch milliseconds
  cover: ImageDTO | null;
  component_count: number;
}

export type SubstrateSort = 'created' | 'name';

export interface SubstrateListParams {
  limit: number;
  cursor: Cursor | null;
  sort: SubstrateSort;
  q: string | null;
  componentId: number | null;
}

export interface SubstratePage {
  items: SubstrateListItem[];
  nextCursor: string | null;
  total?: number;
}

export interface SubstrateUpdateFields {
  name?: string;
  isPublic?: boolean;
  /** Replaces the whole mix. */
  components?: ComponentInput[];
}

export const isSubstrateVisibleTo = (substrate: SubstrateData, userId: number | null): boolean =>
  substrate.is_public || (userId !== null && substrate.substrate_user_id === userId);

export interface SubstrateRepository {
  listMine(userId: number, params: SubstrateListParams): Promise<SubstratePage>;
  listPublic(params: SubstrateListParams): Promise<SubstratePage>;
  findById(id: number): Promise<SubstrateData | null>;
  create(
    name: string,
    userId: number,
    isPublic: boolean,
    components?: ComponentInput[],
  ): Promise<number>;
  /** False when the substrate is not owned by `userId`. */
  update(id: number, userId: number, fields: SubstrateUpdateFields): Promise<boolean>;
  delete(id: number, userId: number): Promise<boolean>;
  cloneFor(sourceId: number, ownerId: number): Promise<number>;
  findOwnCopyOf(sourceId: number, userId: number): Promise<number | null>;
}
