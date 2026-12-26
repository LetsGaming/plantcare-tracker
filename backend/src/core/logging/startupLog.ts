interface InfoLog {
  info(message: string): unknown;
}

/** A wrong value lets clients spoof their address or puts everyone under one rate limit. */
export const logProxyTrust = (hops: number, log: InfoLog): void => {
  let trusted = 'no reverse proxy is trusted';
  if (hops > 0) trusted = `${hops} reverse proxy ${hops === 1 ? 'hop is' : 'hops are'} trusted`;
  log.info(`TRUST_PROXY_HOPS=${hops}: ${trusted}`);
};
