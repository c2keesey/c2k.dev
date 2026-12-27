/** One swell: 1 to 10 commits made in one sitting, to one public repo or to private ones. */
export interface Swell {
  /** First and last commit, ms. The last one sets the swell off. */
  from: number;
  at: number;
  commits: number;
  /** Null for private repos: those are never named */
  repo: string | null;
}

export const DAY = 86_400_000;
/** From commit to shore */
export const TRAVEL = 7 * DAY;
