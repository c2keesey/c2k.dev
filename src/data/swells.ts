/**
 * Which GitHub repo holds each project's history, for the swell field.
 *
 * Public repos are listed here, only where the repo is unmistakably the project. Dotfiles
 * is private, but projects.ts already names its repo in public, so it is listed too.
 * Other private repos are mapped on the server through SWELL_PRIVATE_REPOS
 * ("projectId:repo,projectId:repo"), so their names never appear in this public source;
 * only for projects projects.ts already names, and only their commit counts are used.
 * MAIA's repo belongs to the company and is never read.
 *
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
  dotfiles: 'dotfiles',
};

/** Projects whose history stays off the page whatever the server is configured with. */
const NEVER = new Set(['maia']);

/** server only: every project → repo to count, public and configured private */
export function swellRepos(): Record<string, string> {
  const out: Record<string, string> = { ...SWELL_REPOS };
  for (const pair of (process.env.SWELL_PRIVATE_REPOS ?? '').split(',')) {
    const [id, repo] = pair.split(':').map((s) => s.trim());
    if (id && repo && !NEVER.has(id) && /^[\w.-]+$/.test(repo)) out[id] = repo;
  }
  for (const id of NEVER) delete out[id];
  return out;
}

/** Why a project has no history line, in the words the page uses. */
export const NO_HISTORY: Record<string, string> = {
  maia: 'company repo',
};

export interface SwellsResponse {
  generatedAt: number;
  projects: Record<string, { weekStart: number; days: number[]; scope?: 'all-branches' | 'default-branch' } | 'pending'>;
}
