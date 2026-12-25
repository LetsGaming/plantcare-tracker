interface BaseSubstrateComponent {
  componentId: number;
  parts: number;
}

interface APISubstrateListItem {
  id: number;
  name: string;
  user_id: number;
  is_public: boolean;
  /** Set on a private copy of another user's public substrate. */
  source_substrate_id: number | null;
  created_at: number;
  cover: APIImageDTO | null;
  component_count: number;
}

interface APISubstrateDetail {
  substrate_id: number;
  substrate_user_id: number;
  substrate_name: string;
  is_public: boolean;
  source_substrate_id: number | null;
  substrate_created_at: number;
  cover: APIImageDTO | null;
  images: APIImageDTO[];
  components: APISubstrateComponent[];
}

interface SubstrateView {
  readonly id: number;
  readonly name: string;
  readonly userId: number;
  readonly isPublic: boolean;
  readonly sourceSubstrateId: number | null;
  readonly createdAt: number;
  readonly cover: ImageView | null;
  readonly componentCount: number;
  readonly components: readonly SubstrateComponentView[] | null;
  readonly images?: readonly ImageView[];
  readonly searchText: string;
}
