/**
 * modules/sales/infrastructure/HttpFetcher.ts
 *
 * Wraps Axios and Playwright into a single injectable fetching service.
 * V1 had this logic spread across scrapeUtils.js and directly called from
 * controllers. Now it's a proper infrastructure service with typed interface.
 */

import axios from 'axios';
import type { Browser } from 'playwright';
import dns from 'node:dns';
import { createModuleLogger } from '../../../core/logging';
import { getConfig } from '../../../core/config';
import { OUTBOUND_LIMITS } from '../../../core/http/outbound';
import { isSafePublicUrl } from './publicUrl';

dns.setDefaultResultOrder('ipv4first');

const log = createModuleLogger('HttpFetcher');

// ── Browser singleton ─────────────────────────────────────────────────────────

export const BROWSER_IDLE_MS = 10 * 60 * 1000;

let browserPromise: Promise<Browser> | null = null;
let idleTimer: NodeJS.Timeout | null = null;
let activeUses = 0;

const clearIdleTimer = (): void => {
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = null;
};

const getBrowser = async (): Promise<Browser> => {
  if (!browserPromise) {
    const launching = import('playwright')
      .then(({ chromium }) =>
        chromium.launch({
          // launch headless in prod but headed in dev for easier debugging
          headless: getConfig().headlessBrowser,
          args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
        }),
      )
      .then((b) => {
        b.once('disconnected', () => {
          if (browserPromise === launching) browserPromise = null;
        });
        return b;
      });
    launching.catch(() => {
      if (browserPromise === launching) browserPromise = null;
    });
    browserPromise = launching;
  }
  return browserPromise;
};

export const closeBrowser = async (): Promise<void> => {
  clearIdleTimer();
  const pending = browserPromise;
  browserPromise = null;
  if (pending) {
    const browser = await pending.catch(() => null);
    await browser?.close();
  }
};

const scheduleIdleClose = (): void => {
  clearIdleTimer();
  if (activeUses > 0) return;
  idleTimer = setTimeout(() => {
    idleTimer = null;
    void closeBrowser().catch((err: unknown) => log.warn('Idle browser close failed', { err }));
  }, BROWSER_IDLE_MS);
  idleTimer.unref();
};

const withBrowser = async <T>(use: (browser: Browser) => Promise<T>): Promise<T> => {
  activeUses++;
  clearIdleTimer();
  try {
    return await use(await getBrowser());
  } finally {
    activeUses--;
    scheduleIdleClose();
  }
};

// ── Axios fetch with retry ────────────────────────────────────────────────────

const HTML_ACCEPT = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8';
const JSON_ACCEPT = 'application/json,text/plain;q=0.9,*/*;q=0.8';

const hostOf = (url: string): string => {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
};

export interface FetchedDocument {
  html: string;
  /** URL after redirects. */
  finalUrl: string;
}

const requestWithAxios = async <T>(
  url: string,
  accept: string,
  retries = 2,
): Promise<{ data: T; finalUrl: string } | null> => {
  try {
    const response = await axios.get<T>(url, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36',
        Accept: accept,
        'Accept-Language': 'de-DE,de;q=0.9,en;q=0.8',
      },
      timeout: 15_000,
      ...OUTBOUND_LIMITS,
    });
    const finalUrl =
      (response.request as { res?: { responseUrl?: string } } | undefined)?.res?.responseUrl ?? url;
    return { data: response.data, finalUrl };
  } catch (err: unknown) {
    const axiosErr = err as { response?: { status: number }; message: string };
    if (retries > 0 && (!axiosErr.response || axiosErr.response.status >= 500)) {
      const delay = (3 - retries) * 2000;
      log.warn(`Retrying ${hostOf(url)} in ${delay}ms... (${retries} left)`);
      await new Promise((resolve) => setTimeout(resolve, delay));
      return requestWithAxios<T>(url, accept, retries - 1);
    }
    log.error(`Final failure for ${hostOf(url)}`, { err: axiosErr });
    return null;
  }
};

const fetchWithAxios = async (url: string): Promise<FetchedDocument | null> => {
  const res = await requestWithAxios<string>(url, HTML_ACCEPT);
  if (!res || typeof res.data !== 'string') return null;
  return { html: res.data, finalUrl: res.finalUrl };
};

// ── Chromium fetch ────────────────────────────────────────────────────────────

const fetchWithChromium = (url: string): Promise<FetchedDocument | null> =>
  withBrowser((browser) => fetchPage(browser, url));

const fetchPage = async (browser: Browser, url: string): Promise<FetchedDocument | null> => {
  const context = await browser.newContext({
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36',
    locale: 'de-DE',
  });

  try {
    const page = await context.newPage();
    await page.route('**/*.{png,jpg,jpeg,gif,webp,svg,css,woff,woff2}', (route) => {
      void route.abort();
    });

    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    await page.waitForTimeout(1500);

    // Passed as a string to avoid TS "Cannot find name 'window'" errors in Node environment
    await page.evaluate('window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" })');

    await page.waitForTimeout(1000);

    return { html: await page.content(), finalUrl: page.url() };
  } catch (err: unknown) {
    log.error(`Chromium fetch failed for ${hostOf(url)}`, { err });
    return null;
  } finally {
    await context.close().catch((err: unknown) => {
      log.warn(`Could not close the browser context for ${hostOf(url)}`, { err });
    });
  }
};

// ── Public API ────────────────────────────────────────────────────────────────

export const fetchDocument = async (
  url: string,
  useChromium: boolean,
): Promise<FetchedDocument | null> => {
  return useChromium ? fetchWithChromium(url) : fetchWithAxios(url);
};

export const fetchHtml = async (url: string, useChromium: boolean): Promise<string | null> => {
  return (await fetchDocument(url, useChromium))?.html ?? null;
};

const PROBE_TIMEOUT_MS = 5_000;

const isImageResponse = (headers: Record<string, unknown>): boolean =>
  /^image\//i.test(String(headers['content-type'] ?? ''));

/**
 * True when the URL answers 2xx with an image content type; HEAD first, GET when HEAD is not accepted.
 * Non-public targets and redirects are refused, since the URL comes from a scraped page.
 */
export const probeImage = async (url: string): Promise<boolean> => {
  if (!(await isSafePublicUrl(url))) return false;
  const headers = {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36',
    Accept: 'image/*,*/*;q=0.8',
  };
  try {
    const head = await axios.head(url, {
      headers,
      timeout: PROBE_TIMEOUT_MS,
      maxRedirects: 0,
    });
    if (isImageResponse(head.headers)) return true;
  } catch {
    // Some servers reject HEAD; the GET below decides
  }
  try {
    const get = await axios.get<NodeJS.ReadableStream & { destroy(): void }>(url, {
      headers,
      timeout: PROBE_TIMEOUT_MS,
      maxRedirects: 0,
      responseType: 'stream',
    });
    get.data.destroy();
    return isImageResponse(get.headers);
  } catch {
    return false;
  }
};

export const fetchJson = async <T>(url: string): Promise<T | null> => {
  const res = await requestWithAxios<T>(url, JSON_ACCEPT);
  if (!res || typeof res.data !== 'object' || res.data === null) return null;
  return res.data;
};
