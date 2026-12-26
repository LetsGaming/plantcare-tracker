import axios from 'axios';
import { OUTBOUND_LIMITS } from '../../../../core/http/outbound';

const TIMEOUT_MS = 10_000;

const request = async (url: string, accept: string, options?: RequestOptions): Promise<unknown> => {
  const res = await axios({
    url,
    method: options?.method ?? 'GET',
    data: options?.data,
    headers: { 'User-Agent': 'Mozilla/5.0', Accept: accept },
    timeout: TIMEOUT_MS,
    ...OUTBOUND_LIMITS,
  });
  return res.data;
};

export interface RequestOptions {
  method?: string;
  data?: unknown;
}

export const fetchJson = (url: string, options?: RequestOptions): Promise<unknown> =>
  request(url, 'application/json', options);

export const fetchHtml = async (url: string): Promise<string> =>
  String(await request(url, 'text/html'));
