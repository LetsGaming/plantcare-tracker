import { createModuleLogger } from '../../../core/logging/logger';
import type { RecognitionLogger } from '../domain/Recognition';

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
