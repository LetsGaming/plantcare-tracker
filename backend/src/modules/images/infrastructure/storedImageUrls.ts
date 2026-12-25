import { getSqlite } from '../../../core/database/db';

export const allStoredImageUrls = (): Iterable<string> =>
  getSqlite().prepare<[], string>('SELECT image_url FROM images').pluck().iterate();
