import type { Swell } from '@/lib/voyage';
import type { Entry } from './paint';

/** What a swell says, over and over along its line */
export const written = ({ repo, commits, at }: Swell) =>
  `${repo ?? 'private project'}  ${commits} commit${commits === 1 ? '' : 's'}  ${new Date(at).toLocaleString('en-US', { month: 'short', day: 'numeric' })}  /  `;

/** The sea, newest at the top: that is where they come from. What has no name to give is left to the map. */
export const entriesOf = (swells: Swell[]): Entry[] =>
  swells.filter((swell) => swell.repo).sort((a, b) => b.at - a.at).slice(0, 64).map((swell) => ({ text: written(swell), at: swell.at }));
