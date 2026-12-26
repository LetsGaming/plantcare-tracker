/** What is known beyond the genus: trade varieties and the kinds of variegation. */

import type { CareFieldKey } from './careData';

export type NoteKind = 'science' | 'grower';

export interface CatalogueNote {
  en: string;
  de: string;
  kind: NoteKind;
  sources: string[];
}

export type CatalogueNotes = Partial<Record<CareFieldKey, CatalogueNote>>;

export interface Variety {
  /** The names it is sold under. */
  match: string[];
  species: string | null;
  variety: string;
  notes: CatalogueNotes;
}

export interface GenusCatalogue {
  genus: string;
  varieties: Variety[];
  /** By species epithet. */
  species: Record<string, { notes: CatalogueNotes }>;
}

export interface VariegationType {
  key: string;
  match: string[];
  label: { en: string; de: string };
  notes: CatalogueNotes;
}
