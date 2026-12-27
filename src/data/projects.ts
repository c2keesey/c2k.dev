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
  /** What opens on the second click or tap */
  action?: string;
  /** "r, g, b" */
  color: string;
  /** Stands in for `color` on card text in the light theme, for colors too pale to read there */
  warmColor?: string;
  hero?: 'maia' | 'flux';
  /** Position on the desktop map, in percent */
  x: number;
  y: number;
}

export const PROJECTS: Project[] = [
  {
    id: 'maia', name: 'MAIA', tagline: 'Property maps',
    description: 'I’m the CTO at MAIA. You can ask a question about a property in plain English and see the answer on a map.',
    action: 'See examples',
    badge: 'startup', status: 'ONLINE', pulseRate: 2,
    tech: ['TypeScript', 'Python', 'FastAPI', 'Postgres', 'GCP'],
    link: 'https://maia-analytics.com', linkText: 'Visit MAIA',
    color: '6, 182, 212', hero: 'maia', x: 10, y: 17.5,
  },
  {
    id: 'c2k', name: 'c2k.page', tagline: 'This site',
    description: 'I turned my git history into waves off Ocean Beach. Each line takes a week to reach shore. Thicker lines mean more commits.',
    action: 'How it works',
    badge: 'web', status: 'ONLINE', pulseRate: 2.5,
    tech: ['Astro', 'TypeScript', 'Canvas', 'Cloudflare'],
    link: 'https://c2k.page', linkText: 'Open the chart',
    color: '168, 85, 247', x: 31.5, y: 33.5,
  },
  {
    id: 'flux', name: 'Flux Gauntlet', tagline: '300 LEDs on my arm',
    description: 'I wrapped 16 rings of LEDs around my forearm and put a button on each finger so I can change the pattern mid-song.',
    action: 'Try the effects',
    badge: 'hardware', status: 'STANDBY', pulseRate: 7,
    tech: ['C++', 'FastLED', 'ESP32'],
    color: '249, 115, 22', hero: 'flux', x: 50, y: 87.5,
  },
  {
    id: 'corne', name: 'Corne', tagline: 'My split keyboard',
    description: 'I get by with 42 keys because most do double duty. Tap F for an F, hold it for Shift, or press it with D for Return.',
    action: 'See my keymap',
    badge: 'hardware', status: 'ONLINE', pulseRate: 4,
    tech: ['ZMK', 'C', 'KiCad'],
    color: '6, 182, 212', x: 50, y: 70.5,
  },
  {
    id: 'spotifydl', name: 'Spotify DL', tagline: 'Offline DJ library',
    description: 'When I add a track to a Spotify playlist, I want that exact version on my laptop. My fork checks the recording before it downloads it and exports sets to rekordbox.',
    action: 'See how it matches',
    badge: 'open source', status: 'ONLINE', pulseRate: 4,
    tech: ['Python', 'yt-dlp', 'FastAPI', 'React', 'rekordbox'],
    link: 'https://github.com/c2keesey/spotify-dl', linkText: 'Source on GitHub',
    color: '74, 222, 128', x: 30.5, y: 69.5,
  },
  {
    id: 'selecta', name: 'Selecta', tagline: 'DJ app for the Mac',
    description: 'My own DJ app, built to replace Rekordbox. It’s made for a DDJ-400 or FLX4 and plays two decks. While a song is on, it sorts all my other songs by how well they would mix with it and says why. It also saves every mix, so I can find a transition I liked and load it up again.',
    badge: 'mac app', status: 'DEPLOYING', pulseRate: 2, wip: true,
    tech: ['Swift', 'SwiftUI', 'C++', 'Metal', 'MIDI', 'SQLite'],
    color: '255, 178, 36', warmColor: '166, 92, 0', x: 30.5, y: 90,
  },
  {
    id: 'spotify', name: 'Spotify Macro', tagline: 'Sorting my liked songs',
    description: 'I hit Like on Spotify. Every morning a script sorts those songs by record label, artist tags and 30 seconds of audio. A song can go in more than one folder.',
    action: 'Watch it sort',
    badge: 'automation', status: 'ONLINE', pulseRate: 4,
    tech: ['Python', 'Spotify API', 'EfficientNet', 'scikit-learn', 'React', 'cron'],
    color: '34, 197, 94', x: 10, y: 86.5,
  },
  {
    id: 'console', name: 'Agent Console', tagline: 'My phone dashboard',
    description: 'I use this to track habits, check on my machines and talk to Claude. When I want a new feature I ask for it right in the app.',
    action: 'Try the app',
    badge: 'agents', status: 'ONLINE', pulseRate: 2,
    tech: ['TypeScript', 'React', 'Node.js', 'Claude Agent SDK', 'systemd'],
    color: '129, 140, 248', x: 50, y: 12,
  },
  {
    id: 'dotfiles', name: 'Dotfiles', tagline: 'My terminal setup',
    description: 'I keep my shell, editor, shortcuts and Claude Code skills in one repo. On a new machine I clone it and run one script to link everything into place.',
    action: 'Browse my commands',
    badge: 'tooling', status: 'ONLINE', pulseRate: 3.5,
    tech: ['Bash', 'Zsh', 'Claude Code', 'Tmux', 'Ghostty'],
    link: 'https://github.com/c2keesey/dotfiles', linkText: 'My setup on GitHub',
    color: '168, 85, 247', x: 58, y: 31.5,
  },
  {
    id: 'statusline', name: 'Codex Statusline', tagline: 'Codex in tmux',
    description: 'I wanted to know if I’d hit my weekly Codex limit early. A little Go program puts my pace in tmux alongside CPU and memory use.',
    action: 'Read the gauges',
    badge: 'open source', status: 'ONLINE', pulseRate: 3,
    tech: ['Go', 'Codex', 'tmux', 'Agent Deck'],
    link: 'https://github.com/c2keesey/codex-statusline', linkText: 'Source on GitHub',
    color: '16, 185, 129', x: 90, y: 29.5,
  },
  {
    id: 'secretgate', kind: 'satellite', name: 'Secret Gate', tagline: 'Approve by phone',
    description: 'When Claude Code needs sudo or a secret from 1Password, my phone buzzes. I approve or deny the request in Telegram.',
    badge: 'security', status: 'DEPLOYING', pulseRate: 1.5, wip: true,
    tech: ['Python', '1Password CLI', 'Telegram', 'Claude Code'],
    link: 'https://github.com/c2keesey/secret-gate', linkText: 'Plugin on GitHub',
    color: '239, 68, 68', x: 76, y: 44,
  },
  {
    id: 'techdigest', kind: 'satellite', name: 'Tech Digest', tagline: 'My daily changelog',
    description: 'Every morning Claude reads the release notes for the tools I use and sends me a summary on Telegram. I can talk to Claude through the same bot.',
    badge: 'automation', status: 'ONLINE', pulseRate: 5,
    tech: ['Python', 'Claude CLI', 'Telegram', 'GitHub API', 'cron'],
    link: 'https://github.com/c2keesey/tech-digest', linkText: 'Source on GitHub',
    color: '139, 92, 246', x: 94.5, y: 45,
  },
  {
    id: 'lightning', name: 'Lightning Cloud', tagline: 'A thunderstorm lamp',
    description: 'I put four strips of LEDs inside a cloud. An ESP32 draws the branches of each lightning bolt as it flashes.',
    action: 'See the lightning',
    badge: 'hardware', status: 'STANDBY', pulseRate: 8,
    tech: ['C++', 'FastLED', 'ESP32'],
    link: 'https://www.reddit.com/r/FastLED/comments/pptclq/my_first_fastled_project_lightning_cloud_with_4/', linkText: 'Watch it on Reddit',
    color: '200, 210, 255', warmColor: '79, 94, 176', x: 70.5, y: 91.5,
  },
  {
    id: 'propeller', kind: 'satellite', name: 'Propeller Scrape', tagline: 'Concert alerts',
    description: 'I get a Telegram message when concert tickets in SF, LA or Boulder show up on Propeller’s rewards page.',
    badge: 'utility', status: 'ONLINE', pulseRate: 5,
    tech: ['Python', 'BeautifulSoup', 'Telegram', 'cron'],
    link: 'https://github.com/c2keesey/propeller-scrape', linkText: 'Source on GitHub',
    color: '249, 115, 22', x: 92, y: 74,
  },
  {
    id: 'panecmd', desktopOnly: true, kind: 'satellite', name: 'Pane Skill', tagline: 'Side pane for Claude Code',
    description: 'I wanted to read a diff and keep the conversation in view. Now Claude opens files, diffs and logs next to the chat in tmux.',
    badge: 'claude tools', status: 'ONLINE', pulseRate: 4,
    tech: ['Bash', 'tmux', 'Claude Code', 'Helix'],
    link: 'https://github.com/c2keesey/claude-pane-skill', linkText: 'Skill on GitHub',
    color: '239, 68, 68', x: 48, y: 46,
  },
  {
    id: 'playlistai', desktopOnly: true, kind: 'satellite', name: 'Playlist AI', tagline: 'Predicting my playlists',
    description: 'Could a model guess which playlist I’d put a song on? I tried four with the audio features Spotify used to give out and checked them against my playlists.',
    badge: 'ml', status: 'STANDBY', pulseRate: 6,
    tech: ['Python', 'scikit-learn', 'Jupyter', 'Spotify API'],
    link: 'https://github.com/c2keesey/spotify-playlist-ai', linkText: 'Code on GitHub',
    color: '34, 197, 94', x: 5.5, y: 53,
  },
  {
    id: 'djtrainer', kind: 'satellite', name: 'DJ Trainer', tagline: 'Learning the DDJ-FLX4',
    description: 'I made a guide to my DJ controller. Click a knob, fader or pad to see what it does. A model found 13 of the 49 controls in a photo. The other 36 positions are estimates.',
    badge: 'learning', status: 'STANDBY', pulseRate: 7,
    tech: ['JavaScript', 'Python', 'CoreML', 'SAM'],
    color: '236, 72, 153', x: 15, y: 52,
  },
  {
    id: 'songsorter', kind: 'satellite', name: 'Song Sorter', tagline: 'Which song would you pick?',
    description: 'I pick which of two songs I’d rather hear right now. After enough rounds I have a ranking of my Spotify library.',
    badge: 'web app', status: 'STANDBY', pulseRate: 6,
    tech: ['TypeScript', 'React', 'Zustand', 'Radix UI', 'Tailwind'],
    link: 'https://github.com/c2keesey/spotify-song-sorter', linkText: 'Source on GitHub',
    color: '16, 185, 129', x: 9.5, y: 37.5,
  },
  {
    id: 'momentplayer', kind: 'satellite', name: 'Moment Player', tagline: 'Ask about a podcast',
    description: 'When I lose the thread of a podcast, I can pause and ask a question. The iPhone app uses the transcript to answer and I pick up where I left off.',
    badge: 'ios', status: 'STANDBY', pulseRate: 5, wip: true,
    tech: ['Swift', 'SwiftUI', 'Python', 'FastAPI', 'LLM'],
    color: '99, 102, 241', x: 25.5, y: 47.5,
  },
  {
    id: 'alldifferent', kind: 'satellite', name: 'All Look Different', tagline: 'Guess the nationality',
    description: 'I made a European version of alllooksame.com. You get a portrait from Wikimedia Commons and a choice of three nationalities.',
    action: 'Start guessing',
    badge: 'game', status: 'ONLINE', pulseRate: 4,
    tech: ['JavaScript', 'Wikidata', 'Wikimedia Commons', 'Cloudflare Workers'],
    link: 'https://alllookdifferent.c2k.page', linkText: 'Play all 18',
    color: '245, 158, 11', x: 30.5, y: 11,
  },
  {
    id: 'vibe', kind: 'satellite', name: 'Vibe Framework', tagline: 'Edit a site from the site',
    description: 'I added a chat box to every page of an Astro starter. I can ask Claude Code for a change from my phone and watch the page reload.',
    badge: 'tooling', status: 'DEPLOYING', pulseRate: 2.5, wip: true,
    tech: ['Astro', 'TypeScript', 'Bun', 'Claude Code', 'SSE'],
    color: '192, 132, 252', x: 74, y: 10,
  },
  {
    id: 'polymarket', kind: 'satellite', name: 'Polymarket Bot', tagline: 'Testing betting hunches',
    description: 'I used past Polymarket prices and simulated trades to test for bias. Most ideas fell apart. One about midrange underdogs held up on a second test.',
    badge: 'research', status: 'STANDBY', pulseRate: 6,
    tech: ['Python', 'pandas', 'Polymarket API'],
    color: '20, 184, 166', x: 93, y: 61.5,
  },
  {
    id: 'calsync', kind: 'satellite', name: 'Cal Sync', tagline: 'A calendar from a note',
    description: 'We make plans in a shared Apple Note. This puts them on Google Calendar and keeps both up to date, wherever we edit them.',
    badge: 'automation', status: 'ONLINE', pulseRate: 5,
    tech: ['Python', 'Google Calendar API', 'AppleScript', 'launchd'],
    color: '132, 204, 22', x: 15, y: 66.5,
  },
  {
    id: 'parley', name: 'Parley', tagline: 'Talk to coding agents',
    description: 'I can walk away from the keyboard and keep coding. Parley reads replies aloud, one session at a time. I say “okay computer” to interrupt and answer.',
    action: 'Try Parley',
    badge: 'open source', status: 'ONLINE', pulseRate: 2.5,
    tech: ['Python', 'Claude Code', 'Codex', 'OpenAI', 'whisper.cpp', 'tmux'],
    link: 'https://github.com/c2keesey/parley', linkText: 'Source on GitHub',
    color: '59, 130, 246', x: 72.5, y: 70,
  },
];

export interface EdgeSpec {
  from: string;
  to: string;
  label: string;
}

/** Real connections between projects. */
export const EDGES: EdgeSpec[] = [
  { from: 'maia', to: 'dotfiles', label: 'work setup' },
  { from: 'maia', to: 'c2k', label: 'MAIA demo' },
  { from: 'c2k', to: 'dotfiles', label: 'systemd unit' },
  { from: 'statusline', to: 'dotfiles', label: 'installed by dotfiles' },
  { from: 'statusline', to: 'parley', label: 'Codex tools' },
  { from: 'c2k', to: 'corne', label: 'keymap demo' },
  { from: 'dotfiles', to: 'corne', label: 'key bindings' },
  { from: 'dotfiles', to: 'secretgate', label: 'Claude Code plugin' },
  { from: 'dotfiles', to: 'propeller', label: 'scheduled jobs' },
  { from: 'corne', to: 'flux', label: 'hand-soldered' },
  { from: 'corne', to: 'lightning', label: 'hand-soldered' },
  { from: 'flux', to: 'lightning', label: 'ESP32 + FastLED' },
  { from: 'corne', to: 'spotify', label: 'hotkey macros' },
  { from: 'spotify', to: 'propeller', label: 'scheduled jobs' },
  { from: 'secretgate', to: 'propeller', label: 'Telegram bots' },
  { from: 'techdigest', to: 'secretgate', label: 'Telegram bots' },
  { from: 'techdigest', to: 'dotfiles', label: 'scheduled jobs' },
  { from: 'console', to: 'c2k', label: 'same container' },
  { from: 'console', to: 'dotfiles', label: 'CI runners' },
  { from: 'panecmd', to: 'dotfiles', label: 'Claude Code skill' },
  { from: 'panecmd', to: 'secretgate', label: 'Claude Code tools' },
  { from: 'playlistai', to: 'spotify', label: 'Spotify API' },
  { from: 'songsorter', to: 'spotify', label: 'Spotify API' },
  { from: 'songsorter', to: 'playlistai', label: 'song ranking' },
  { from: 'djtrainer', to: 'playlistai', label: 'on-device ML' },
  { from: 'spotifydl', to: 'spotify', label: 'audio for the sorter' },
  { from: 'momentplayer', to: 'maia', label: 'LLM backend' },
  { from: 'momentplayer', to: 'c2k', label: 'custom interface' },
  { from: 'alldifferent', to: 'c2k', label: 'Cloudflare' },
  { from: 'alldifferent', to: 'songsorter', label: 'web apps' },
  { from: 'vibe', to: 'c2k', label: 'Astro and Bun' },
  { from: 'vibe', to: 'dotfiles', label: 'Claude Code' },
  { from: 'polymarket', to: 'techdigest', label: 'Python' },
  { from: 'polymarket', to: 'propeller', label: 'data collection' },
  { from: 'calsync', to: 'dotfiles', label: 'launchd config' },
  { from: 'calsync', to: 'spotify', label: 'Mac automation' },
  { from: 'parley', to: 'dotfiles', label: 'agent skills + hooks' },
  { from: 'parley', to: 'panecmd', label: 'terminal agent tools' },
  { from: 'djtrainer', to: 'spotifydl', label: 'DJ practice' },
  { from: 'selecta', to: 'spotifydl', label: 'plays its files' },
  { from: 'selecta', to: 'spotify', label: 'my playlists' },
];

/** Connections only the mobile card stack draws. */
export const MOBILE_EDGES: EdgeSpec[] = [
  { from: 'parley', to: 'secretgate', label: 'agent hooks' },
];
