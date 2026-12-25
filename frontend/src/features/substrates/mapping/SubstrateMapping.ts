/** List items carry no mix (`components` is null); only details do, with legacy `substrate_*` names. */
import ComponentMapper from "@/features/components/mapping/ComponentMapping";
import { toCoverView, toImageViews } from "@/shared/mapping/ImageMapping";

export default class SubstrateMapper {
  static searchTextOf(name: string): string {
    return name.toLowerCase();
  }

  static mapListItem(substrate: APISubstrateListItem): SubstrateView {
    return Object.freeze({
      id: substrate.id,
      name: substrate.name,
      userId: substrate.user_id,
      isPublic: substrate.is_public,
      sourceSubstrateId: substrate.source_substrate_id ?? null,
      createdAt: substrate.created_at,
      cover: toCoverView(substrate.cover),
      componentCount: substrate.component_count ?? 0,
      components: null,
      searchText: SubstrateMapper.searchTextOf(substrate.name),
    });
  }

  static mapDetail(substrate: APISubstrateDetail): SubstrateView {
    const components = Object.freeze(
      (substrate.components ?? []).map((component) => ComponentMapper.mapSubstratePart(component)),
    );
    return Object.freeze({
      id: substrate.substrate_id,
      name: substrate.substrate_name,
      userId: substrate.substrate_user_id,
      isPublic: substrate.is_public,
      sourceSubstrateId: substrate.source_substrate_id ?? null,
      createdAt: substrate.substrate_created_at,
      cover: toCoverView(substrate.cover),
      componentCount: components.length,
      components,
      images: toImageViews(substrate.images),
      searchText: SubstrateMapper.searchTextOf(substrate.substrate_name),
    });
  }
}
