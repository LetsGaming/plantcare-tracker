import { z } from 'zod';
import { NAME_MAX_LENGTH } from '../../../core/config/constants';
import { parseOrThrow } from '../../../core/validation';

const LANGUAGE_TAG = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8}){0,2}$/;

const plantText = (field: 'species' | 'name') =>
  z
    .string({ error: `${field} must be a single text.` })
    .trim()
    .max(NAME_MAX_LENGTH, `${field} must be at most ${NAME_MAX_LENGTH} characters.`)
    .default('');

const plantFields = { species: plantText('species'), name: plantText('name') };

const needsPlant = (query: { species: string; name: string }): boolean =>
  query.species !== '' || query.name !== '';
const NEEDS_PLANT = 'species or name query parameter is required.';

const profileQuery = z
  .object({
    ...plantFields,
    lang: z.string().regex(LANGUAGE_TAG, 'lang must be a language tag such as "en"').optional(),
  })
  .refine(needsPlant, NEEDS_PLANT);

const languageFromHeader = (header: string | undefined): string | undefined => {
  const first = header?.split(',')[0]?.split(';')[0]?.trim();
  return first && LANGUAGE_TAG.test(first) ? first : undefined;
};

export const parseProfileQuery = (query: unknown, acceptLanguage?: string) => {
  const parsed = parseOrThrow(profileQuery, query, 'Invalid care query.');
  return {
    species: parsed.species,
    name: parsed.name,
    language: parsed.lang ?? languageFromHeader(acceptLanguage) ?? 'en',
  };
};

const linksQuery = z.object(plantFields).refine(needsPlant, NEEDS_PLANT);

export const parseLinksQuery = (query: unknown) =>
  parseOrThrow(linksQuery, query, 'Invalid care query.');
