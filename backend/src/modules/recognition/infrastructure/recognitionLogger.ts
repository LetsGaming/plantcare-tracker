import { createModuleLogger } from '../../../core/logging/logger';
import type { RecognitionLogger } from '../domain/Recognition';

/** Adapts the pino-style call order `(obj, msg)` used by recognition to the Winston module logger. */
export const createRecognitionLogger = (
  base: Pick<ReturnType<typeof createModuleLogger>, 'warn' | 'info'> = createModuleLogger(
    'Recognition',
  ),
): RecognitionLogger => {
  const call =
    (level: 'warn' | 'info') =>
    (first: string | object, second?: string): void => {
      if (typeof first === 'string') base[level](first);
      else base[level](second ?? '', first as Record<string, unknown>);
    };
  return { warn: call('warn'), info: call('info') } as RecognitionLogger;
};

export const recognitionLogger: RecognitionLogger = createRecognitionLogger();
