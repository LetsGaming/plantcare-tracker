/** Puts the care files behind the resolver: Kew names the species, the catalogue the varieties. */

import type { CareDataSource, GenusProfile } from '../domain/careData';
import { comparableName } from '../domain/comparableName';
import type { Knowledge } from '../domain/nameParts';
import { identifyPlant, type PlantIdentity } from '../domain/plantIdentity';
import { toWords } from '../domain/plantName';

export const profileOfGenus = (source: CareDataSource, genus: string): GenusProfile | null => {
  const isNamed = (candidate: string) => candidate.toLowerCase() === genus;
  return (
    source.profiles().find((profile) => isNamed(profile.genus)) ??
    source.profiles().find((profile) => profile.synonyms.some(isNamed)) ??
    null
  );
};

const knowledgeOf = (source: CareDataSource, genus: string): Knowledge => {
  const moved = profileOfGenus(source, genus)?.genus.toLowerCase();
  const genera = [...new Set([genus, moved ?? genus])];
  const data = genera.flatMap((name) => source.speciesOf(name) ?? []);
  const catalogued = genera.flatMap((name) => source.catalogueOf(name) ?? []);
  const known = new Set(
    data.flatMap(({ species }) =>
      Object.entries(species).flatMap(([accepted, facts]) =>
        [accepted, ...facts.synonyms].map(comparableName),
      ),
    ),
  );
  const mapped = new Set(
    catalogued.flatMap(({ varieties, species }) => [
      ...Object.keys(species),
      ...varieties.flatMap((variety) => variety.species ?? []),
    ]),
  );
  return {
    isSpecies: (epithet) =>
      known.has(`${genus} ${epithet}`) ||
      mapped.has(epithet) ||
      // Without any list of species a Latin-looking word is the best reading.
      (data.length === 0 && catalogued.length === 0 && /^[a-z]{3,}(a|um|us|ii|is)$/.test(epithet)),
    // Names are read after their genus, so a listed name may not repeat it.
    varieties: catalogued
      .flatMap(({ varieties }) => varieties)
      .map((variety) => ({
        ...variety,
        match: variety.match.map((phrase) =>
          toWords(phrase)
            .filter((word) => word !== genus)
            .join(' '),
        ),
      })),
    variegation: source.variegationTypes(),
  };
};

export const resolvePlant = (
  source: CareDataSource,
  input: { species: string; name: string },
): PlantIdentity | null =>
  identifyPlant(
    input,
    (genus) => knowledgeOf(source, genus),
    (genus) =>
      profileOfGenus(source, genus) !== null ||
      source.speciesOf(genus) !== null ||
      source.catalogueOf(genus) !== null,
  );
