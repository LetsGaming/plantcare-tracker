import type { CareLink, CareNote, CareProfile } from "@/features/plants/types/care";

const field = (text: string | null) => ({
  text,
  sources: text ? ["https://www.rhs.org.uk/plants/monstera/growing-guide"] : [],
});

export const careProfile = (over: Partial<CareProfile> = {}): CareProfile => ({
  genus: "Monstera",
  species: "Monstera deliciosa",
  fields: {
    light: field("Bright light."),
    water: field("Water when dry."),
    humidity: field("Humid air."),
    temperature: { ...field("Warm."), minC: 16, maxC: 29 },
    substrate: field("Airy mix."),
    fertilizer: field(null),
    toxicity: { ...field("Calcium oxalate crystals."), level: "toxic" },
    problems: field("Spider mites."),
  },
  nature: {
    scope: "species",
    family: "Araceae",
    lifeform: "epiphyte",
    climate: "wet tropical",
    areas: ["Mexico Southeast", "Guatemala"],
    records: 42,
    speciesCount: null,
    tempC: [20, 27],
    humidity: [70, 88],
  },
  attribution: [
    {
      name: "GBIF",
      citation: "Occurrence data retrieved from GBIF.org.",
      url: "https://www.gbif.org",
      license: "CC BY 4.0",
    },
  ],
  ...over,
});

export const careNote = (over: Partial<CareNote> = {}): CareNote => ({
  section: "light",
  text: "Variegated leaves need more light.",
  kind: "science",
  appliesTo: "Albo",
  sources: ["https://example.org/papers/variegation"],
  ...over,
});

export const careLink = (over: Partial<CareLink> = {}): CareLink => ({
  source: "wikipedia",
  sourceName: "Wikipedia",
  url: "https://en.wikipedia.org/wiki/Monstera_deliciosa",
  title: "Monstera deliciosa",
  ...over,
});
