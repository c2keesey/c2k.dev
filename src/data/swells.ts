/**
 * Which public GitHub repo holds each project's history, for the swell field.
 *
 * Only public repos are listed, and only where the repo is unmistakably the project.
 * Projects without an entry ride in the field as "no public history" (a dashed crest,
 * readings "--"): MAIA and Dotfiles are private, and the rest have no public repo.
 * The repo names never reach the page; only the counts do.
 */
export const SWELL_REPOS: Record<string, string> = {
  c2k: 'c2k.dev',
  parley: 'parley',
  statusline: 'codex-statusline',
  secretgate: 'secret-gate',
  techdigest: 'tech-digest',
  propeller: 'propeller-scrape',
  panecmd: 'claude-pane-skill',
  playlistai: 'spotify-playlist-ai',
  songsorter: 'spotify-song-sorter',
  alldifferent: 'All-look-different',
  corne: 'zmk-config-corne-2',
  flux: 'Flux-Gauntlet',
  lightning: 'LightningCloud',
};

/** Why a project has no history line, in the words the page uses. */
export const NO_HISTORY: Record<string, string> = {
  maia: 'private repo',
  dotfiles: 'private repo',
};

export interface SwellsResponse {
  generatedAt: number;
  projects: Record<string, { weekStart: number; days: number[] } | 'pending'>;
}
