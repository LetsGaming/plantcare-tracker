import { toWords } from './plantName';

/** A botanical name without hybrid marks, so spellings compare. */
export const comparableName = (name: string): string =>
  toWords(name)
    .filter((word) => word !== '×' && word !== 'x')
    .join(' ');
