/** Formatting for the almanac. Times are shown in San Francisco's own time zone. */
const TZ = 'America/Los_Angeles';

const hm = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TZ });
const day = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: TZ });
const hourOnly = new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hour12: false, timeZone: TZ });

export const fmtHM = (t: number) => hm.format(t);
export const fmtDay = (t: number) => day.format(t).toLowerCase().replace(',', '');
/** hours since local midnight in SF, 0..24 */
export function localHours(t: number) {
  const parts = new Intl.DateTimeFormat('en-GB', { hour: 'numeric', minute: 'numeric', second: 'numeric', hour12: false, timeZone: TZ }).formatToParts(t);
  const get = (k: string) => Number(parts.find((p) => p.type === k)?.value ?? 0);
  return (get('hour') % 24) + get('minute') / 60 + get('second') / 3600;
}
export const fmtHour = (t: number) => hourOnly.format(t);

export function fmtAgo(ms: number) {
  const d = ms / 86_400_000;
  if (ms < 3_600_000) return `${Math.max(1, Math.round(ms / 60_000))}m ago`;
  if (ms < 86_400_000) return `${Math.round(ms / 3_600_000)}h ago`;
  if (d < 60) return `${Math.round(d)}d ago`;
  if (d < 730) return `${Math.round(d / 30.4)}mo ago`;
  return `${Math.round(d / 365)}y ago`;
}
export function fmtDays(d: number) {
  if (d < 1.5) return `${Math.round(d * 24)}h`;
  if (d < 60) return `${d < 10 ? d.toFixed(1) : Math.round(d)}d`;
  if (d < 730) return `${Math.round(d / 30.4)}mo`;
  return `${(d / 365).toFixed(1)}y`;
}
