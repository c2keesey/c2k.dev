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
    color: '168, 85, 247', x: 29.5, y: 33.5,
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
    description: 'I mapped the modifier keys to the home row. I hold F for Shift, tap it to type an F and press D and F together for Return.',
    action: 'See my keymap',
    badge: 'hardware', status: 'ONLINE', pulseRate: 4,
    tech: ['ZMK', 'C', 'KiCad'],
    color: '6, 182, 212', x: 50, y: 70.5,
  },
  {
    id: 'spotifydl', name: 'Spotify DL', tagline: 'Offline DJ library',
    description: 'My fork keeps a copy of my Spotify playlists on my laptop. It checks for remixes and live versions before downloading each track and exports sets to rekordbox.',
    action: 'See how it matches',
    badge: 'open source', status: 'ONLINE', pulseRate: 4,
    tech: ['Python', 'yt-dlp', 'FastAPI', 'React', 'rekordbox'],
    link: 'https://github.com/c2keesey/spotify-dl', linkText: 'Source on GitHub',
    color: '74, 222, 128', x: 32, y: 69.5,
  },
  {
    id: 'selecta', name: 'Selecta', tagline: 'Two-deck DJ app for Mac',
    description: 'I’m building a replacement for rekordbox that works with the DDJ-400 and FLX4. It ranks tracks to mix in next and saves each transition so I can play it back.',
    action: 'Mix two tracks',
    badge: 'Mac app', status: 'DEPLOYING', pulseRate: 2, wip: true,
    tech: ['Swift', 'SwiftUI', 'C++', 'Metal', 'MIDI', 'SQLite'],
    color: '255, 178, 36', warmColor: '166, 92, 0', x: 32, y: 90,
  },
  {
    id: 'spotify', name: 'Spotify Macro', tagline: 'Sorting my liked songs',
    description: 'Every morning a script goes through my Liked Songs on Spotify. It uses the record label, artist tags and 30 seconds of audio to pick folders for each song.',
    action: 'Watch it sort',
    badge: 'automation', status: 'ONLINE', pulseRate: 4,
    tech: ['Python', 'Spotify API', 'EfficientNet', 'scikit-learn', 'React', 'cron'],
    color: '34, 197, 94', x: 10, y: 86.5,
  },
  {
    id: 'console', name: 'Agent Console', tagline: 'My phone dashboard',
    description: 'I check off habits and keep an eye on my servers from my phone. If I want a new feature, I ask for it right in the app.',
    action: 'Try the app',
    badge: 'agents', status: 'ONLINE', pulseRate: 2,
    tech: ['TypeScript', 'React', 'Node.js', 'Claude Agent SDK', 'systemd'],
    color: '129, 140, 248', x: 53, y: 12,
  },
  {
    id: 'dotfiles', name: 'Dotfiles', tagline: 'My terminal setup',
    description: 'One script sets up my shell, editor, shortcuts and coding agents on a new machine. I made a status line for Claude Code and Codex that tells me if I’ll hit my weekly limit early.',
    action: 'See the status line',
    badge: 'tooling', status: 'ONLINE', pulseRate: 3.5,
    tech: ['Zsh', 'tmux', 'Ghostty', 'Helix', 'Claude Code', 'Codex', 'Go'],
    link: 'https://github.com/c2keesey/codex-statusline', linkText: 'Status line on GitHub',
    color: '168, 85, 247', x: 58, y: 33.5,
  },
  {
    id: 'lightning', name: 'Lightning Cloud', tagline: 'A thunderstorm lamp',
    description: 'I put four strips of LEDs inside a cloud. An ESP32 draws the branches of each lightning bolt as it flashes.',
    action: 'See the lightning',
    badge: 'hardware', status: 'STANDBY', pulseRate: 8,
    tech: ['C++', 'FastLED', 'ESP32'],
    link: 'https://www.reddit.com/r/FastLED/comments/pptclq/my_first_fastled_project_lightning_cloud_with_4/', linkText: 'Watch it on Reddit',
    color: '200, 210, 255', warmColor: '79, 94, 176', x: 74, y: 82,
  },
  {
    id: 'alldifferent', name: 'All Look Different', tagline: 'Guess the nationality',
    description: 'I made a European version of alllooksame.com. You get a portrait from Wikimedia Commons and a choice of three nationalities.',
    action: 'Start guessing',
    badge: 'game', status: 'ONLINE', pulseRate: 4,
    tech: ['JavaScript', 'Wikidata', 'Wikimedia Commons', 'Cloudflare Workers'],
    link: 'https://alllookdifferent.c2k.page', linkText: 'Play all 18',
    color: '245, 158, 11', x: 30.5, y: 11,
  },
  {
    id: 'parley', name: 'Parley', tagline: 'Talk to coding agents',
    description: 'Parley reads my coding agents’ replies aloud, one at a time. I can dictate a response to the session I’m listening to.',
    action: 'Try Parley',
    badge: 'open source', status: 'ONLINE', pulseRate: 2.5,
    tech: ['Python', 'Claude Code', 'Codex', 'OpenAI', 'whisper.cpp', 'tmux'],
    link: 'https://github.com/c2keesey/parley', linkText: 'Source on GitHub',
    color: '59, 130, 246', x: 88, y: 56,
  },
  {
    id: 'small', name: 'Small Projects', tagline: 'Bots, tools, experiments',
    description: 'I made these for one job each, like watching for concert tickets or keeping a calendar up to date.',
    action: 'See them all',
    badge: 'small', status: 'ONLINE', pulseRate: 5,
    tech: ['Python', 'TypeScript', 'Swift', 'Claude Code', 'Telegram'],
    color: '163, 171, 196', x: 10, y: 52,
  },
];

/** A build too small for a card of its own. They share one, `small` above. */
export interface SmallProject
  extends Pick<
    Project,
    'id' | 'name' | 'tagline' | 'description' | 'status' | 'pulseRate' | 'tech' | 'link' | 'linkText' | 'color'
  > {
  group: 'Automations' | 'For Claude Code' | 'Music' | 'Experiments';
}

/** In the order the card lists them, each group together */
export const SMALL: SmallProject[] = [
  {
    id: 'propeller', name: 'Propeller Scrape', tagline: 'Concert alerts',
    description: 'Whenever Propeller lists concert tickets in SF, LA or Boulder, a bot lets me know on Telegram.',
    group: 'Automations', status: 'ONLINE', pulseRate: 5,
    tech: ['Python', 'BeautifulSoup', 'Telegram', 'cron'],
    link: 'https://github.com/c2keesey/propeller-scrape', linkText: 'Source on GitHub',
    color: '249, 115, 22',
  },
  {
    id: 'calsync', name: 'Cal Sync', tagline: 'A calendar from a note',
    description: 'We make plans in a shared Apple Note. This puts them on Google Calendar and keeps both up to date, wherever we edit them.',
    group: 'Automations', status: 'ONLINE', pulseRate: 5,
    tech: ['Python', 'Google Calendar API', 'AppleScript', 'launchd'],
    color: '132, 204, 22',
  },
  {
    id: 'techdigest', name: 'Tech Digest', tagline: 'Release notes on Telegram',
    description: 'Every Monday, Codex summarizes the release notes for the tools I use. I get the digest on Telegram, where I can ask Claude Code to add a tool.',
    group: 'Automations', status: 'ONLINE', pulseRate: 5,
    tech: ['Python', 'Codex', 'Claude Code', 'Telegram', 'GitHub API', 'cron'],
    link: 'https://github.com/c2keesey/tech-digest', linkText: 'Source on GitHub',
    color: '139, 92, 246',
  },
  {
    id: 'secretgate', name: 'Secret Gate', tagline: 'Approve by phone',
    description: 'When Claude Code needs sudo or a secret from 1Password, my phone buzzes. I approve or deny the request in Telegram.',
    group: 'For Claude Code', status: 'DEPLOYING', pulseRate: 1.5,
    tech: ['Python', '1Password CLI', 'Telegram', 'Claude Code'],
    link: 'https://github.com/c2keesey/secret-gate', linkText: 'Plugin on GitHub',
    color: '239, 68, 68',
  },
  {
    id: 'panecmd', name: 'Pane Skill', tagline: 'Side pane for Claude Code',
    description: 'When I ask Claude to show me a diff, it opens next to our chat in tmux. Files open in Helix, diffs in delta and logs in less.',
    group: 'For Claude Code', status: 'ONLINE', pulseRate: 4,
    tech: ['Bash', 'tmux', 'Claude Code', 'Helix'],
    link: 'https://github.com/c2keesey/claude-pane-skill', linkText: 'Skill on GitHub',
    color: '56, 189, 248',
  },
  {
    id: 'vibe', name: 'Vibe Framework', tagline: 'Editing pages by chat',
    description: 'Every page in this Astro template has a chat box. I can ask Claude Code to change the page from my phone and watch it reload.',
    group: 'For Claude Code', status: 'DEPLOYING', pulseRate: 2.5,
    tech: ['Astro', 'TypeScript', 'Bun', 'Claude Code', 'SSE'],
    color: '192, 132, 252',
  },
  {
    id: 'songsorter', name: 'Song Sorter', tagline: 'Ranking my library',
    description: 'I pick which of two songs I’d rather hear right now. After enough rounds I have a ranking of my Spotify library.',
    group: 'Music', status: 'STANDBY', pulseRate: 6,
    tech: ['TypeScript', 'React', 'Zustand', 'Radix UI', 'Tailwind'],
    link: 'https://github.com/c2keesey/spotify-song-sorter', linkText: 'Source on GitHub',
    color: '16, 185, 129',
  },
  {
    id: 'playlistai', name: 'Playlist AI', tagline: 'Predicting my playlists',
    description: 'I trained four models on the audio features Spotify used to share. I checked how often each model picked the same playlist I did.',
    group: 'Music', status: 'STANDBY', pulseRate: 6,
    tech: ['Python', 'scikit-learn', 'Jupyter', 'Spotify API'],
    link: 'https://github.com/c2keesey/spotify-playlist-ai', linkText: 'Code on GitHub',
    color: '34, 197, 94',
  },
  {
    id: 'djtrainer', name: 'DJ Trainer', tagline: 'Learning the DDJ-FLX4',
    description: 'My guide shows what each knob, fader and pad on the controller does. A model found 13 of the 49 controls in a photo. The other 36 positions are estimates.',
    group: 'Music', status: 'STANDBY', pulseRate: 7,
    tech: ['JavaScript', 'Python', 'CoreML', 'SAM'],
    color: '236, 72, 153',
  },
  {
    id: 'momentplayer', name: 'Moment Player', tagline: 'Ask about a podcast',
    description: 'When I lose the thread of a podcast, I can pause and ask a question. The iPhone app uses the transcript to answer and I pick up where I left off.',
    group: 'Experiments', status: 'STANDBY', pulseRate: 5,
    tech: ['Swift', 'SwiftUI', 'Python', 'FastAPI', 'LLM'],
    color: '99, 102, 241',
  },
  {
    id: 'polymarket', name: 'Polymarket Bot', tagline: 'Simulated bets',
    description: 'I used past Polymarket prices to simulate bets. The results for midrange underdogs held up when I repeated the test.',
    group: 'Experiments', status: 'STANDBY', pulseRate: 6,
    tech: ['Python', 'pandas', 'Polymarket API'],
    color: '20, 184, 166',
  },
];

/** Everything I've built, for counting: the shared card stands for what is in it. */
export const BUILDS = [...PROJECTS.filter((p) => p.id !== 'small'), ...SMALL];

export interface EdgeSpec {
  from: string;
  to: string;
  label: string;
}

/**
 * What one project really does for another: uses it, feeds it, runs it, or came out of the
 * same hands. Two that only share a language or a service are not connected. The label reads
 * next to either project's name.
 */
export const EDGES: EdgeSpec[] = [
  { from: 'maia', to: 'c2k', label: 'waves from work' },
  { from: 'maia', to: 'dotfiles', label: 'my work setup' },
  { from: 'dotfiles', to: 'c2k', label: 'nightly text updates' },
  { from: 'console', to: 'c2k', label: 'server stats' },
  { from: 'alldifferent', to: 'c2k', label: 'same domain' },
  { from: 'corne', to: 'flux', label: 'hand-soldered' },
  { from: 'flux', to: 'lightning', label: 'lightning effect' },
  { from: 'corne', to: 'dotfiles', label: 'shortcuts on Linux' },
  { from: 'corne', to: 'spotify', label: 'save-song key' },
  { from: 'spotifydl', to: 'spotify', label: 'audio for the sorter' },
  { from: 'spotifydl', to: 'selecta', label: 'downloaded songs' },
  { from: 'spotify', to: 'selecta', label: 'my playlists' },
  { from: 'console', to: 'spotify', label: 'songs from screenshots' },
  { from: 'console', to: 'dotfiles', label: 'to-do command' },
  { from: 'console', to: 'parley', label: 'voice mode' },
  { from: 'dotfiles', to: 'parley', label: 'Claude Code hook' },
  { from: 'small', to: 'dotfiles', label: 'release notes' },
  { from: 'small', to: 'spotify', label: 'Playlist AI’s data' },
  { from: 'small', to: 'selecta', label: 'same DJ controller' },
  { from: 'small', to: 'c2k', label: 'model for Vibe' },
];
