import { z } from 'zod';
import { NAME_MAX_LENGTH } from '../../../core/config/constants';
import { parseOrThrow } from '../../../core/validation';

const LANGUAGE_TAG = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8}){0,2}$/;

const species = z
  .string({ error: 'species query parameter is required.' })
  .trim()
  .min(1, 'species query parameter is required.')
  .max(NAME_MAX_LENGTH, `species must be at most ${NAME_MAX_LENGTH} characters.`);

const profileQuery = z.object({
  species,
  lang: z.string().regex(LANGUAGE_TAG, 'lang must be a language tag such as "en"').optional(),
});

const languageFromHeader = (header: string | undefined): string | undefined => {
  const first = header?.split(',')[0]?.split(';')[0]?.trim();
  return first && LANGUAGE_TAG.test(first) ? first : undefined;
};

export const parseProfileQuery = (query: unknown, acceptLanguage?: string) => {
  const parsed = parseOrThrow(profileQuery, query, 'Invalid care query.');
  return {
    species: parsed.species,
    language: parsed.lang ?? languageFromHeader(acceptLanguage) ?? 'en',
  };
};

const linksQuery = z.object({ species });

export const parseLinksQuery = (query: unknown) =>
  parseOrThrow(linksQuery, query, 'Invalid care query.');
