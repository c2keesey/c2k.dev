import { COMPANY, isCompany } from './company';

/**
 * Private repos that go by name on the page. Any other stays unnamed, so a new one never
 * names itself.
 */
const NAMED = new Set([
  'spotify-macro', 'selecta', 'dotfiles', 'agent-console', 'vibe-framework', 'photo-triager',
  'quietmail', 'claude-plugins', 'spotify-library-vcs', 'ticket-hub', 'klaudchen',
]);

interface Repo {
  owner: string;
  name: string;
  description?: string | null;
  isPrivate: boolean;
}

/**
 * What the page may call a repo: its name, the company, or nothing. A private repo's name is
 * all that ever leaves the server. Its commit messages, branches and description do not.
 */
export function nameOf({ owner, name, description, isPrivate }: Repo): string | null {
  if (isCompany(owner, name, description)) return COMPANY;
  return !isPrivate || NAMED.has(name) ? name : null;
}
