/** The shape of the shipped care files. A text without a source does not parse. */

import { z } from 'zod';

const sources = z.array(z.url({ protocol: /^https?$/ }));
const text = z.string().trim().min(1).nullable();
const field = z
  .object({ en: text, de: text, sources })
  .refine((f) => (f.en === null) === (f.de === null), 'both languages or neither')
  .refine((f) => f.en === null || f.sources.length > 0, 'a text needs a source');

const degrees = z.number().nullable();

export const genusProfileSchema = z.object({
  genus: z.string().min(1),
  synonyms: z.array(z.string().min(1)),
  fields: z.strictObject({
    light: field,
    water: field,
    humidity: field,
    temperature: field
      .safeExtend({ minC: degrees, maxC: degrees })
      .refine(
        (f) => (f.minC === null && f.maxC === null) || f.sources.length > 0,
        'a temperature needs a source',
      ),
    substrate: field,
    fertilizer: field,
    toxicity: field
      .safeExtend({ level: z.enum(['toxic', 'nontoxic', 'unknown']) })
      .refine(
        (f) => f.level === 'unknown' || f.en !== null,
        'a toxicity level needs a sourced text',
      ),
    problems: field,
  }),
});

const range = z.tuple([z.number(), z.number()]);
const natureRange = z.object({ records: z.number(), tempC: range, humidity: range });

export const genusSpeciesSchema = z.object({
  genus: z.string().min(1),
  sources: z.object({ gbif: z.object({ retrieved: z.string() }) }),
  species: z.record(
    z.string(),
    z.object({
      family: z.string(),
      lifeform: z.string().nullish().default(null),
      climate: z.string().nullish().default(null),
      native: z.array(z.string()),
      synonyms: z.array(z.string()),
      nature: natureRange.nullable(),
    }),
  ),
  genusNature: natureRange.extend({ species: z.number() }).nullable(),
});

export const areasSchema = z.record(z.string(), z.string());
