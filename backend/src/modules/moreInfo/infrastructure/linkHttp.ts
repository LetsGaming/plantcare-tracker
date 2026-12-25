import axios from 'axios';
import { OUTBOUND_LIMITS } from '../../../core/http/outbound';

export const fetchJson = async (
  url: string,
  options?: { method?: string; data?: unknown },
): Promise<unknown> => {
  const res = await axios({
    url,
    method: options?.method ?? 'GET',
    data: options?.data,
    headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
    timeout: 10_000,
    ...OUTBOUND_LIMITS,
  });
  return res.data;
};

export const fetchHtml = async (url: string): Promise<string> => {
  const res = await axios.get<string>(url, {
    headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'text/html' },
    timeout: 10_000,
    ...OUTBOUND_LIMITS,
  });
  return res.data;
};
