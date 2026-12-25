/** Sort and map new components */
export const sortedComponents = (componentIds: number[], parts: Record<number, number>) =>
  componentIds
    .map((id) => ({ componentId: id, parts: parts[id] }))
    .sort((a, b) => a.componentId - b.componentId);

/** Check if component list changed */
export const haveComponentsChanged = (
  substrate: SubstrateView | null,
  componentIds: number[],
  parts: Record<number, number>,
): boolean => {
  const current = (substrate?.components ?? [])
    .map((c) => ({ componentId: c.id, parts: c.parts }))
    .sort((a, b) => a.componentId - b.componentId);
  return JSON.stringify(sortedComponents(componentIds, parts)) !== JSON.stringify(current);
};
