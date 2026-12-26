// Every project on the network. The desktop map and the mobile card stack both
// read this file; the daily project sync edits `tagline` and `description` here.

export type ProjectStatus = 'ONLINE' | 'DEPLOYING' | 'STANDBY';

export interface Project {
  id: string;
  name: string;
  tagline: string;
  description: string;
  badge: string;
  status: ProjectStatus;
  /** Seconds per status-dot pulse: busier projects beat faster */
  pulseRate: number;
  wip?: boolean;
  /** Small builds draw as a labelled point on the desktop map instead of a card */
  kind?: 'satellite';
  /** On the desktop map only, not in the mobile card stack */
  desktopOnly?: boolean;
  tech: string[];
  link?: string;
  linkText?: string;
  /** "r, g, b" */
  color: string;
  hero?: 'maia' | 'flux';
  /** Position on the desktop map, in percent */
  x: number;
  y: number;
}

export const PROJECTS: Project[] = [
  {
    id: 'maia', name: 'MAIA', tagline: 'AI geospatial platform',
    description: 'Ask a question about a property, get a map back. My day job: LLM orchestration, agent workflows, and the property data pipelines underneath.',
    badge: 'startup', status: 'ONLINE', pulseRate: 2,
    tech: ['TypeScript', 'Python', 'FastAPI', 'Postgres', 'GCP'],
    link: 'https://maia-analytics.com', linkText: 'maia-analytics.com',
    color: '6, 182, 212', hero: 'maia', x: 14, y: 16,
  },
  {
    id: 'c2k', name: 'c2k.page', tagline: 'This website',
    description: 'This site. Astro SSR on the OptiPlex under my desk, out through a Cloudflare Tunnel. Every project on it got a hand-built component instead of a card.',
    badge: 'web', status: 'ONLINE', pulseRate: 2.5,
    tech: ['Astro', 'TypeScript', 'Canvas', 'Cloudflare'],
    link: 'https://c2k.page', linkText: 'c2k.page',
    color: '168, 85, 247', x: 36, y: 42,
  },
  {
    id: 'flux', name: 'Flux Gauntlet', tagline: 'LED wearable',
    description: '300 LEDs in 16 rings, addressed as a 3D cylinder so effects travel around the arm instead of along a strip. Seven of them: blast, lightning, fire, firework, casimir, twinkle, pew.',
    badge: 'hardware', status: 'STANDBY', pulseRate: 7,
    tech: ['C++', 'FastLED', 'ESP32'],
    color: '249, 115, 22', hero: 'flux', x: 28, y: 82,
  },
  {
    id: 'corne', name: 'Corne', tagline: '42-key split keyboard',
    description: '42 keys and 7 layers, running ZMK. Combos, home row mods, vim-style arrows. No number row, which sounds worse than it is.',
    badge: 'hardware', status: 'ONLINE', pulseRate: 4,
    tech: ['QMK', 'C', 'KiCad'],
    color: '6, 182, 212', x: 56, y: 54,
  },
  {
    id: 'spotify', name: 'Spotify Macro', tagline: 'Library auto-sorter',
    description: 'Keeps my Spotify library sorted without me. The whole library is cached locally so classification runs offline; a stacked model reads metadata, record label, artist tags and a 30-second audio embedding to pick a folder. Songs it is unsure about show up in a local web panel to triage.',
    badge: 'automation', status: 'ONLINE', pulseRate: 4,
    tech: ['Python', 'Spotify API', 'EfficientNet', 'scikit-learn', 'React', 'launchd'],
    color: '34, 197, 94', x: 10, y: 72,
  },
  {
    id: 'dashboard', name: 'Optiplex Dashboard', tagline: 'Server monitoring PWA',
    description: 'Mobile-first dashboard for the OptiPlex. CPU, memory, disk, network sparklines, cron status and running Claude sessions, all polled live. Installable PWA, reachable over Tailscale.',
    badge: 'infra', status: 'ONLINE', pulseRate: 3,
    tech: ['Next.js', 'TypeScript', 'shadcn/ui', 'SQLite', 'systeminformation'],
    color: '224, 122, 95', x: 56, y: 32,
  },
  {
    id: 'dotfiles', name: 'Dotfiles', tagline: 'Dev environment system',
    description: 'One repo for shell, editor, keybindings, and my Claude Code skills and hooks. Symlinked into place, so setting up a new machine is a clone and a script.',
    badge: 'tooling', status: 'ONLINE', pulseRate: 3.5,
    tech: ['Bash', 'Zsh', 'Claude Code', 'Tmux', 'Ghostty'],
    link: 'https://github.com/c2keesey/dotfiles', linkText: 'github/dotfiles',
    color: '168, 85, 247', x: 48, y: 14,
  },
  {
    id: 'statusline', name: 'Codex Statusline', tagline: 'Native footer + tmux telemetry',
    description: 'A Claude-style status line for Codex. Codex renders its own git, thread, context, model, and limit state; a tiny Go companion adds CPU, memory, weekly burn pace, and Agent Deck identity in tmux.',
    badge: 'open source', status: 'ONLINE', pulseRate: 3,
    tech: ['Go', 'Codex', 'tmux', 'Agent Deck'],
    link: 'https://github.com/c2keesey/codex-statusline', linkText: 'github/codex-statusline',
    color: '16, 185, 129', x: 90, y: 22,
  },
  {
    id: 'secretgate', kind: 'satellite', name: 'Secret Gate', tagline: 'Human-in-the-loop gate',
    description: 'An agent that wants a 1Password secret or a sudo command has to ask my phone first. Telegram sends the request, I reply yes or no, nothing runs without an answer. Ships as a Claude Code plugin.',
    badge: 'security', status: 'DEPLOYING', pulseRate: 1.5, wip: true,
    tech: ['Python', '1Password CLI', 'Telegram', 'Claude Code'],
    link: 'https://github.com/c2keesey/secret-gate', linkText: 'github/secret-gate',
    color: '239, 68, 68', x: 76, y: 20,
  },
  {
    id: 'techdigest', kind: 'satellite', name: 'Tech Digest', tagline: 'Daily release digest',
    description: 'Pulls release notes for everything in my stack, has Claude read them, and sends me the short version on Telegram. The same bot lets me drive a headless Claude session from my phone.',
    badge: 'automation', status: 'ONLINE', pulseRate: 5,
    tech: ['Python', 'Claude CLI', 'Telegram', 'GitHub API', 'cron'],
    link: 'https://github.com/c2keesey/tech-digest', linkText: 'github/tech-digest',
    color: '139, 92, 246', x: 90, y: 36,
  },
  {
    id: 'lightning', name: 'Lightning Cloud', tagline: 'Procedural lightning',
    description: 'A cloud lamp that makes its own lightning. Bolts are generated at runtime with branching forks, then flashed and faded. No animation files, just an ESP32 doing math.',
    badge: 'hardware', status: 'STANDBY', pulseRate: 8,
    tech: ['C++', 'FastLED', 'ESP32'],
    color: '200, 210, 255', x: 68, y: 78,
  },
  {
    id: 'propeller', kind: 'satellite', name: 'Propeller Scrape', tagline: 'Concert ticket monitor',
    description: 'Watches Propeller rewards for concert tickets in LA, SF, and Boulder and pings me on Telegram when something good shows up. Runs on cron and I forget it exists.',
    badge: 'utility', status: 'ONLINE', pulseRate: 5,
    tech: ['Python', 'BeautifulSoup', 'Telegram', 'cron'],
    link: 'https://github.com/c2keesey/propeller-scrape', linkText: 'github/propeller-scrape',
    color: '249, 115, 22', x: 88, y: 50,
  },
  {
    id: 'panecmd', desktopOnly: true, kind: 'satellite', name: 'Pane Skill', tagline: 'Claude tmux side pane',
    description: 'Claude Code skill that throws files, diffs, and command output into a managed tmux side pane instead of the chat log. Routes each through Helix, delta, or less depending on what it is.',
    badge: 'claude tools', status: 'ONLINE', pulseRate: 4,
    tech: ['Bash', 'tmux', 'Claude Code', 'Helix'],
    link: 'https://github.com/c2keesey/claude-pane-skill', linkText: 'github/claude-pane-skill',
    color: '239, 68, 68', x: 30, y: 28,
  },
  {
    id: 'playlistai', desktopOnly: true, kind: 'satellite', name: 'Playlist AI', tagline: 'ML playlist sorter',
    description: 'The first attempt at auto-sorting my liked songs, back when Spotify still handed out audio features. Random forests against gradient boosting against SVMs against a small net, scored on my own playlists.',
    badge: 'ml', status: 'STANDBY', pulseRate: 6,
    tech: ['Python', 'scikit-learn', 'Jupyter', 'Spotify API'],
    link: 'https://github.com/c2keesey/spotify-playlist-ai', linkText: 'github/spotify-playlist-ai',
    color: '34, 197, 94', x: 22, y: 56,
  },
  {
    id: 'djtrainer', name: 'DJ Trainer', tagline: 'Learn the DDJ-FLX4',
    description: 'Click any knob, fader or pad on a Pioneer DDJ-FLX4 and it tells you what that one does. The hotspots come from an on-device SAM and CoreML pipeline that finds the controls in a photo, because placing them all by hand was not happening.',
    badge: 'learning', status: 'ONLINE', pulseRate: 4,
    tech: ['JavaScript', 'Vite', 'Python', 'CoreML', 'SAM'],
    color: '236, 72, 153', x: 42, y: 70,
  },
  {
    id: 'songsorter', kind: 'satellite', name: 'Song Sorter', tagline: 'Pairwise library ranker',
    description: 'Ranks a Spotify library by making you pick between two songs, over and over, until fuzzy taste comes out as an ordered list. React and Zustand over the Spotify Web API.',
    badge: 'web app', status: 'STANDBY', pulseRate: 6,
    tech: ['TypeScript', 'React', 'Zustand', 'Radix UI', 'Tailwind'],
    link: 'https://github.com/c2keesey/spotify-song-sorter', linkText: 'github/song-sorter',
    color: '16, 185, 129', x: 10, y: 44,
  },
  {
    id: 'momentplayer', kind: 'satellite', name: 'Moment Player', tagline: 'Podcast AI companion',
    description: 'Podcast player for iOS. Pause on a line you did not follow, ask about it, get an answer with the transcript as context, then keep going. SwiftUI on the front, a Python transcript and LLM service behind it.',
    badge: 'ios', status: 'STANDBY', pulseRate: 5, wip: true,
    tech: ['Swift', 'SwiftUI', 'Python', 'FastAPI', 'LLM'],
    color: '99, 102, 241', x: 74, y: 64,
  },
  {
    id: 'alldifferent', kind: 'satellite', name: 'All Look Different', tagline: 'Border-desk face quiz',
    description: 'Eighteen real British, German and French faces at a border desk, and you stamp the passport you think each one holds. Freely licensed portraits from Wikidata and Wikimedia Commons, a global roster on Cloudflare Workers, and a European answer to alllooksame.com.',
    badge: 'game', status: 'ONLINE', pulseRate: 4,
    tech: ['JavaScript', 'Wikidata', 'Wikimedia Commons', 'Cloudflare Workers'],
    link: 'https://alllookdifferent.c2k.page', linkText: 'alllookdifferent.c2k.page',
    color: '245, 158, 11', x: 66, y: 42,
  },
  {
    id: 'vibe', kind: 'satellite', name: 'Vibe Framework', tagline: 'In-app agent, live reload',
    description: 'Astro template with a chat panel on every page, wired to a Claude Code session on the host machine. Ask it to change something and Vite refreshes the page while you watch. Works from my phone over Tailscale, which is either very good or very bad.',
    badge: 'tooling', status: 'DEPLOYING', pulseRate: 2.5, wip: true,
    tech: ['Astro', 'TypeScript', 'Bun', 'Claude Code', 'SSE'],
    color: '192, 132, 252', x: 64, y: 8,
  },
  {
    id: 'polymarket', kind: 'satellite', name: 'Polymarket Bot', tagline: 'Behavioral edge research',
    description: 'Backtest and paper-trade harness for behavioral biases on prediction markets. Public read-only data, no wallet, no real money. Most of the hypotheses died in the gauntlet; the mid-range underdog one survived replication.',
    badge: 'research', status: 'STANDBY', pulseRate: 6,
    tech: ['Python', 'pandas', 'Polymarket API'],
    color: '20, 184, 166', x: 90, y: 68,
  },
  {
    id: 'calsync', kind: 'satellite', name: 'Cal Sync', tagline: 'Apple Note ↔ Calendar',
    description: 'Plans get written in a shared Apple Note, not a calendar app. This syncs that note to a Google Calendar both ways, and identifies the calendar by a marker instead of its name so renaming it does not quietly break the sync.',
    badge: 'automation', status: 'ONLINE', pulseRate: 5,
    tech: ['Python', 'Google Calendar API', 'AppleScript', 'launchd'],
    color: '132, 204, 22', x: 8, y: 88,
  },
  {
    id: 'parley', name: 'Parley', tagline: 'Two-way voice for coding agents',
    description: 'Turns terminal coding agents into a real voice loop: replies are spoken as they land, long jobs can narrate themselves, and a wake phrase lets me answer hands-free. One queue keeps every session from talking over the others.',
    badge: 'open source', status: 'ONLINE', pulseRate: 2.5,
    tech: ['Python', 'Claude Code', 'Codex', 'OpenAI', 'whisper.cpp', 'tmux'],
    link: 'https://github.com/c2keesey/parley', linkText: 'github/parley',
    color: '59, 130, 246', x: 48, y: 90,
  },
];

export interface EdgeSpec {
  from: string;
  to: string;
  label: string;
}

/** Real connections between projects. */
export const EDGES: EdgeSpec[] = [
  { from: 'maia', to: 'dotfiles', label: 'primary workspace' },
  { from: 'maia', to: 'c2k', label: 'showcase piece' },
  { from: 'c2k', to: 'dotfiles', label: 'co-hosted on optiplex' },
  { from: 'statusline', to: 'dotfiles', label: 'installed by dotfiles' },
  { from: 'statusline', to: 'parley', label: 'codex tooling' },
  { from: 'c2k', to: 'corne', label: 'interactive keymap' },
  { from: 'dotfiles', to: 'corne', label: 'keyboard config' },
  { from: 'dotfiles', to: 'secretgate', label: 'claude code plugin' },
  { from: 'dotfiles', to: 'propeller', label: 'cron on optiplex' },
  { from: 'corne', to: 'flux', label: 'hand-soldered' },
  { from: 'corne', to: 'lightning', label: 'hand-soldered' },
  { from: 'flux', to: 'lightning', label: 'ESP32 + FastLED' },
  { from: 'corne', to: 'spotify', label: 'hotkey macros' },
  { from: 'spotify', to: 'propeller', label: 'background automation' },
  { from: 'secretgate', to: 'propeller', label: 'telegram bots' },
  { from: 'techdigest', to: 'secretgate', label: 'telegram bots' },
  { from: 'techdigest', to: 'dotfiles', label: 'cron on optiplex' },
  { from: 'dashboard', to: 'c2k', label: 'co-hosted on optiplex' },
  { from: 'dashboard', to: 'dotfiles', label: 'monitored services' },
  { from: 'dashboard', to: 'techdigest', label: 'monitors crons' },
  { from: 'panecmd', to: 'dotfiles', label: 'claude code skill' },
  { from: 'panecmd', to: 'secretgate', label: 'claude tools' },
  { from: 'playlistai', to: 'spotify', label: 'spotify api' },
  { from: 'songsorter', to: 'spotify', label: 'spotify api' },
  { from: 'songsorter', to: 'playlistai', label: 'library sorting' },
  { from: 'djtrainer', to: 'playlistai', label: 'on-device ML' },
  { from: 'djtrainer', to: 'songsorter', label: 'react web apps' },
  { from: 'momentplayer', to: 'maia', label: 'LLM backend' },
  { from: 'momentplayer', to: 'c2k', label: 'hand-built UI' },
  { from: 'alldifferent', to: 'c2k', label: 'cloudflare' },
  { from: 'alldifferent', to: 'songsorter', label: 'browser frontends' },
  { from: 'vibe', to: 'c2k', label: 'same astro + bun stack' },
  { from: 'vibe', to: 'dotfiles', label: 'claude code harness' },
  { from: 'polymarket', to: 'techdigest', label: 'agent-driven python' },
  { from: 'polymarket', to: 'propeller', label: 'public api scrapers' },
  { from: 'calsync', to: 'dotfiles', label: 'launchd plist in dotfiles' },
  { from: 'calsync', to: 'spotify', label: 'launchd on the mac' },
  { from: 'parley', to: 'dotfiles', label: 'agent skills + hooks' },
  { from: 'parley', to: 'panecmd', label: 'terminal agent tools' },
];

/** Connections only the mobile card stack draws. */
export const MOBILE_EDGES: EdgeSpec[] = [
  { from: 'parley', to: 'secretgate', label: 'agent hooks' },
];
