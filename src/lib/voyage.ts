/** One swell: 1 to 10 commits made in one sitting, to one public repo, to MAIA or to private repos. */
export interface Swell {
  /** First and last commit, ms. The last one sets the swell off. */
  from: number;
  at: number;
  commits: number;
  /** A public repo's name, or MAIA for company work. Null for private repos, never named. */
  repo: string | null;
}

export const DAY = 86_400_000;
/** From commit to shore */
export const TRAVEL = 7 * DAY;
