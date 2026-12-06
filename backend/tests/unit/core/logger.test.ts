import { Writable } from 'node:stream';
import { afterEach, describe, expect, it } from 'vitest';
import { transports } from 'winston';

import { createModuleLogger, logger } from '../../../src/core/logging/logger';
import { createRecognitionLogger } from '../../../src/modules/recognition/infrastructure/recognitionLogger';

const captured: string[] = [];
const transport = new transports.Stream({
  stream: new Writable({
    write(chunk, _enc, done) {
      captured.push(String(chunk));
      done();
    },
  }),
});

logger.add(transport);
afterEach(() => {
  captured.length = 0;
});

const lastEntry = () => JSON.parse(captured.at(-1) ?? '{}') as Record<string, unknown>;

describe('error serialization', () => {
  it('writes the cause of an Error passed as err', () => {
    logger.error('Job failed', { err: new Error('disk full') });
    const err = lastEntry()['err'] as Record<string, unknown>;
    expect(err).toMatchObject({ errorType: 'Error', message: 'disk full' });
    expect(typeof err['stack']).toBe('string');
  });

  it('writes the cause of an Error passed as error', () => {
    logger.error('Job failed', { error: new TypeError('bad input') });
    expect(lastEntry()['error']).toMatchObject({ errorType: 'TypeError', message: 'bad input' });
  });

  it('keeps non-Error meta untouched', () => {
    logger.warn('Odd', { err: 'plain text' });
    expect(lastEntry()['err']).toBe('plain text');
  });
});

describe('recognition logger adapter', () => {
  it('maps the pino argument order to message and meta', () => {
    const log = createRecognitionLogger(createModuleLogger('Recognition'));
    log.warn({ err: new Error('model missing'), imageId: 4 }, 'embedding failed');
    const entry = lastEntry();
    expect(entry['message']).toBe('embedding failed');
    expect(entry['module']).toBe('Recognition');
    expect(entry['imageId']).toBe(4);
    expect(entry['err']).toMatchObject({ message: 'model missing' });
  });

  it('passes a plain message through', () => {
    createRecognitionLogger(createModuleLogger('Recognition')).warn('just text');
    expect(lastEntry()['message']).toBe('just text');
  });
});
