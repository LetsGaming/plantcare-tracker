import { z, type ZodType } from 'zod';
import { ValidationError } from '../errors';

/** Declared so the schemas do not drop it; controllers read it from the body. */
export const TzOffsetField = z.union([z.string(), z.number()]).optional();
/** Any value: an unusable name is ignored instead of rejected. */
export const TzNameField = z.unknown().optional();

export function parseOrThrow<T>(schema: ZodType<T>, input: unknown, message: string): T {
  const result = schema.safeParse(input);
  if (!result.success) {
    const fields = Object.fromEntries(
      result.error.issues.map((issue) => [issue.path.join('.') || '_', issue.message]),
    );
    throw new ValidationError(message, fields);
  }
  return result.data;
}
