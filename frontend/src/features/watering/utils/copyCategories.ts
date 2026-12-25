export const copyCategories = (list: readonly Category[]): Category[] =>
  list.map((category) => ({ ...category }));
