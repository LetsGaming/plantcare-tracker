interface Component {
  id: number;
  name: string;
  finenessId: number;
  fineness: string;
  imageUrl?: string;
}

interface SubstrateComponent extends Omit<Component, "finenessId"> {
  description: string;
  parts: number;
}

interface AddComponent extends Omit<Component, "id" | "fineness"> {
  image?: File;
}

interface EditComponent {
  name?: string;
  fineness?: number;
}

/** There is no `component_description` field. */
interface APISubstrateComponent {
  component_id: number;
  component_name: string;
  component_fineness: string;
  component_parts: number;
}

interface APIComponentListItem {
  id: number;
  name: string;
  fineness_id: number;
  fineness_name: string;
  cover: APIImageDTO | null;
}

interface APIComponentDetail extends APIComponentListItem {
  images: APIImageDTO[];
}

interface APIComponentUsage {
  substrate_count: number;
}

/** Components embedded in a substrate carry no fineness id and no images. */
interface ComponentView {
  readonly id: number;
  readonly name: string;
  readonly finenessId: number | null;
  readonly fineness: string;
  readonly cover: ImageView | null;
  readonly images?: readonly ImageView[];
  readonly searchText: string;
}

interface SubstrateComponentView extends ComponentView {
  readonly parts: number;
}

interface APIFinenessLevel {
  fineness_id: number;
  fineness_name: string;
}
