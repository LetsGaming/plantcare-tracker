/** Numbers below this are Unix seconds, anything at or above is milliseconds. */
const SECONDS_MILLIS_CUTOVER = 1e11;

export const toEpochMillis = (input: string | number | Date): number | null => {
  const ms =
    typeof input === 'number'
      ? input < SECONDS_MILLIS_CUTOVER
        ? input * 1000
        : input
      : new Date(input).getTime();
  return Number.isFinite(ms) ? ms : null;
};

export const toEpochSeconds = (input: string | number | Date): number | null => {
  const ms = toEpochMillis(input);
  return ms === null ? null : Math.floor(ms / 1000);
};
