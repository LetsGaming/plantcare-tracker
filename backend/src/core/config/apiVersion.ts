/** The refresh cookie path is scoped to this version, so routes and cookie must share it. */

import fs from 'fs';
import path from 'path';
import { getConfig } from './env';

const DEFAULT_VERSION = 'v2';

let cachedVersion: string | null = null;

export function getApiVersionPath(): string {
  if (cachedVersion) return cachedVersion;

  const configured = getConfig().apiVersionPath;
  if (configured) {
    cachedVersion = configured;
    return cachedVersion;
  }

  try {
    const raw = fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf-8');
    const pkg = JSON.parse(raw) as { versionPath?: string };
    cachedVersion = pkg.versionPath ?? DEFAULT_VERSION;
  } catch {
    cachedVersion = DEFAULT_VERSION;
  }
  return cachedVersion;
}

export function getApiBasePath(): string {
  return `/api/${getApiVersionPath()}`;
}
