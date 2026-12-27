export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;

/** From the horizon to the beach */
export const TRAVEL = 7 * DAY;

/** One line on the water: 1 to 10 commits to the same repo, made close together. */
export interface Swell {
  /** When its last commit was made, ms */
  at: number;
  commits: number;
  /** Named only when the repo is public */
  repo: string | null;
}

export interface SwellsResponse {
  /** Newest first, reaching back two weeks: the second one is what a replay starts with */
  swells: Swell[];
}
