/** One swell: 1 to 10 commits made in one sitting, to one repo or to MAIA */
export interface Swell {
  /** First and last commit, ms. The last one sets the swell off. */
  from: number;
  at: number;
  commits: number;
  /** Its name, or MAIA for company work. Null for private repos that go unnamed. */
  repo: string | null;
}

export const DAY = 86_400_000;
/** From commit to shore */
export const TRAVEL = 7 * DAY;
/** Past the beach, the lines wear down between these, as shares of that trip */
export const BAY: [number, number] = [1.05, 1.33];

/** The page's clock comes round again after this long, so the sea never runs dry */
export const LOOP = 2 * TRAVEL;

/** How long ago a swell set off, on a clock that comes round */
export const ageOf = (at: number, now: number) => (((now - at) % LOOP) + LOOP) % LOOP;

/** Every swell of the last two weeks, with the round before and the round after. Oldest first. */
export function rounds(swells: Swell[], now: number): { swell: Swell; id: number }[] {
  const recent = swells.flatMap((swell, id) => (now - swell.at < LOOP ? [{ swell, id }] : []));
  return [-LOOP, 0, LOOP].flatMap((by) =>
    recent.map(({ swell, id }) => ({ swell: { ...swell, at: swell.at + by }, id })),
  );
}
