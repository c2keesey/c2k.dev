import { CLIPS, CUES, type Clip, type ClipId, type CueId, type Span } from './parley-clips';

// Parley's rules, run on recorded lines: replies wait in one queue, one voice
// is audible at a time, and an open microphone holds everything else back.
// It plays one full round by itself and then starts the next. Nothing here
// listens: your side of the conversation is recorded too.

export const SESSION_IDS = ['checkout', 'search', 'docs'] as const;
export type SessionId = (typeof SESSION_IDS)[number];
export type Speaker = SessionId | 'you';

/** Something said without a break, by one speaker. */
export interface Block {
  speaker: Speaker;
  parts: { clip: Clip; at: number }[];
  length: number;
  words: { text: string; at: number; announce: boolean }[];
}

/** A block, or what is left of it, waiting for its turn. */
export interface Waiting {
  block: Block;
  from: number;
  /** Clock reading when it joined the line */
  landed: number;
}

/** A stretch of a block that has been said, and where it sits on the tape. */
export interface Said {
  block: Block;
  from: number;
  to: number;
  at: number;
}

export type Mode = 'idle' | 'speaking' | 'waking' | 'listening' | 'sending' | 'stopping';
export type SessionState = 'done' | 'working' | 'speaking' | 'paused' | number;
export type Sound = 'off' | 'loading' | 'on' | 'failed';

export interface Snapshot {
  mode: Mode;
  caption: Block | null;
  /** How many of the caption's words have been said */
  spoken: number;
  /** A number is the place in line, from 1 */
  sessions: Record<SessionId, SessionState>;
  /** Where dictation goes */
  screen: SessionId;
  /** Seconds the microphone has been open */
  elapsed: number;
  /** Your message, while it sits in the prompt */
  typed: string;
  /** The session on screen is working */
  busy: boolean;
  paused: boolean;
  sound: Sound;
}

/** Silence between two blocks */
export const GAP = 0.45;
/** How far the line is pushed back while the microphone is open */
const HOLD = 1.4;
/** Quiet between two rounds */
const REST = 4;
/** Tape kept behind the playhead */
const MEMORY = 20;

function block(speaker: Speaker, ...ids: ClipId[]): Block {
  let at = 0;
  const parts: Block['parts'] = [];
  const words: Block['words'] = [];
  for (const id of ids) {
    const clip: Clip = CLIPS[id];
    parts.push({ clip, at });
    for (const [text, start] of clip.words) {
      words.push({ text, at: at + start, announce: id.endsWith('-name') });
    }
    at += clip.length + 0.2;
  }
  return { speaker, parts, words, length: at - 0.2 };
}

/** Plays the recording, once the visitor turns sound on. */
class Voice {
  sound: Sound = 'off';
  private ctx?: AudioContext;
  private buffer?: AudioBuffer;
  private playing: AudioBufferSourceNode[] = [];

  async load() {
    this.sound = 'loading';
    try {
      this.ctx ??= new AudioContext();
      void this.ctx.resume();
      if (!this.buffer) {
        const file = await fetch('/parley/voice.mp3');
        if (!file.ok) throw new Error(`voice.mp3: ${file.status}`);
        this.buffer = await this.ctx.decodeAudioData(await file.arrayBuffer());
      }
      // Turned off again while loading
      if (this.sound === 'loading') this.sound = 'on';
    } catch {
      this.sound = 'failed';
    }
  }

  mute() {
    this.sound = 'off';
    this.stop();
  }

  play(block: Block, from: number) {
    this.stop();
    for (const { clip, at } of block.parts) {
      const skip = Math.max(0, from - at);
      if (skip < clip.length) {
        const source = this.start(clip, Math.max(0, at - from), skip);
        if (source) this.playing.push(source);
      }
    }
  }

  cue(id: CueId) {
    this.start(CUES[id]);
  }

  stop() {
    for (const source of this.playing) source.stop();
    this.playing = [];
  }

  /** Follow the page: silent while its tab is hidden. */
  suspend(hidden: boolean) {
    void (hidden ? this.ctx?.suspend() : this.ctx?.resume());
  }

  close() {
    this.stop();
    void this.ctx?.close();
  }

  private start(span: Span, delay = 0, skip = 0) {
    if (this.sound !== 'on' || !this.ctx || !this.buffer) return;
    const source = this.ctx.createBufferSource();
    source.buffer = this.buffer;
    source.connect(this.ctx.destination);
    source.start(this.ctx.currentTime + delay, span.at + skip, span.length - skip);
    return source;
  }
}

export class ParleyLoop {
  mode: Mode = 'idle';
  /** Seconds of tape used. It stands still while nothing happens. */
  tape = 0;
  /** Seconds since the showcase opened */
  clock = 0;
  said: Said[] = [];
  queue: Waiting[] = [];
  /** The block being said now. Its last entry in `said` grows with it. */
  live: { block: Block; offset: number; then: () => void } | null = null;
  /** Extra room between the playhead and the first block in line */
  slack = 0;
  snapshot: Snapshot;

  private timer: { left: number; then: () => void } | null = null;
  /** Sessions still busy, with the reply each will finish on */
  private working = new Map<SessionId, { left: number; reply: ClipId }>();
  /** What is left of this round's script, in order */
  private script: { when: () => boolean; then: () => void }[] = [];
  private round = 0;
  private paused: boolean;
  private screen: SessionId = 'checkout';
  private caption: Block | null = null;
  private lastAgent: SessionId | null = null;
  private elapsed = 0;
  private typed = '';
  private voice = new Voice();
  private listeners = new Set<() => void>();
  private key = '';

  constructor(paused = false) {
    this.paused = paused;
    this.begin();
    this.snapshot = this.read();
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  getSnapshot = () => this.snapshot;

  // ── What the visitor can do ──

  togglePause() {
    this.paused = !this.paused;
    if (this.paused) this.voice.stop();
    else this.replay();
    this.publish();
  }

  async toggleSound() {
    const { voice } = this;
    if (voice.sound === 'on' || voice.sound === 'loading') {
      voice.mute();
      this.publish();
      return;
    }
    this.paused = false;
    const loading = voice.load();
    this.publish();
    await loading;
    this.replay();
    this.publish();
  }

  setHidden(hidden: boolean) {
    this.voice.suspend(hidden);
    if (!hidden) this.replay();
  }

  dispose() {
    this.voice.close();
  }

  // ── One round ──

  /**
   * Three replies land close together. You answer the first one while it is
   * still talking, skip the second, and the round ends on the answer to you.
   * Each round puts the next session on screen.
   */
  private begin() {
    const [first, second, third] = SESSION_IDS.map(
      (_, i) => SESSION_IDS[(this.round + i) % SESSION_IDS.length],
    );
    this.round++;
    this.screen = first;
    this.caption = null;
    this.lastAgent = null;
    this.working = new Map([
      [first, { left: 1.4, reply: `${first}-report` }],
      [second, { left: 3.6, reply: `${second}-report` }],
      [third, { left: 4.6, reply: `${third}-report` }],
    ]);
    const heard = (session: SessionId, share: number) => () =>
      this.live?.block.speaker === session && this.live.offset > this.live.block.length * share;
    this.script = [
      { when: heard(first, 0.56), then: () => this.answer() },
      { when: heard(second, 0.45), then: () => this.skip() },
      {
        when: () => this.mode === 'idle' && !this.working.size,
        then: () => this.wait(REST, () => this.begin()),
      },
    ];
  }

  /** "okay computer", your message, "send it" */
  private answer() {
    const { screen } = this;
    const ask = block('you', `${screen}-ask`);
    this.interrupt('waking');
    this.say(block('you', 'wake'), 0, () => {
      this.voice.cue('wake');
      this.mode = 'listening';
      this.elapsed = 0;
      this.wait(0.45, () => this.say(ask, 0, () => this.wait(0.6, () => this.send(ask))));
    });
  }

  private send(ask: Block) {
    this.say(block('you', 'send'), 0, () => {
      this.mode = 'sending';
      // Parley transcribes, types the message into the prompt, then submits it
      this.wait(0.5, () => {
        this.typed = ask.words.map((w) => w.text).join(' ');
        this.wait(1.2, () => {
          this.typed = '';
          this.voice.cue('send');
          this.working.set(this.screen, { left: 5, reply: `${this.screen}-answer` });
          this.resume();
        });
      });
    });
    this.caption = ask;
  }

  /** "okay computer, stop talking": drops this reply and keeps the rest of the line. */
  private skip() {
    this.interrupt('stopping');
    this.say(block('you', 'stop'), 0, () => {
      this.voice.cue('stop');
      const dropped = this.queue.shift()!;
      // The line closes up from where it stood
      this.slack += dropped.block.length - dropped.from + GAP;
      this.resume();
    });
  }

  // ── The clock ──

  tick(dt: number) {
    if (this.paused) return;
    this.clock += dt;
    for (const [session, job] of this.working) {
      job.left -= dt;
      if (job.left <= 0) {
        this.working.delete(session);
        this.enqueue(session, job.reply);
      }
    }

    if (this.mode !== 'idle') this.tape += dt;
    if (this.mode === 'listening') this.elapsed += dt;
    const hold = this.micOpen || this.mode === 'stopping' ? HOLD : 0;
    this.slack += (hold - this.slack) * (1 - Math.exp(-dt * 9));

    if (this.live) {
      const { live } = this;
      live.offset = Math.min(live.offset + dt, live.block.length);
      this.said.at(-1)!.to = live.offset;
      if (live.offset === live.block.length) {
        this.live = null;
        live.then();
      }
    } else if (this.timer) {
      const { timer } = this;
      timer.left -= dt;
      if (timer.left <= 0) {
        this.timer = null;
        timer.then();
      }
    }

    if (this.script[0]?.when()) this.script.shift()!.then();

    while (this.said[0] && this.said[0].at + this.said[0].to - this.said[0].from < this.tape - MEMORY) {
      this.said.shift();
    }
    this.publish();
  }

  /** Seconds from the playhead to the first block in line */
  get lead() {
    if (this.live && this.live.block.speaker !== 'you') {
      return this.live.block.length - this.live.offset + GAP;
    }
    return this.slack + (this.mode === 'speaking' ? (this.timer?.left ?? 0) : 0);
  }

  // ── Rules ──

  private get micOpen() {
    return this.mode === 'waking' || this.mode === 'listening' || this.mode === 'sending';
  }

  private enqueue(session: SessionId, reply: ClipId) {
    // Parley names the session only when the voice changes to another one
    const before = this.queue.at(-1)?.block.speaker ?? this.lastAgent;
    const ids: ClipId[] = before === session ? [reply] : [`${session}-name`, reply];
    this.queue.push({ block: block(session, ...ids), from: 0, landed: this.clock });
    if (this.mode === 'idle') this.drain(0.6);
  }

  private drain = (lead = GAP) => {
    if (!this.queue.length) {
      this.mode = 'idle';
      this.voice.cue('done');
      return;
    }
    this.mode = 'speaking';
    this.wait(lead, () => {
      const { block, from } = this.queue.shift()!;
      this.lastAgent = block.speaker as SessionId;
      this.say(block, from, () => this.drain());
    });
  };

  private say(block: Block, offset: number, then: () => void) {
    this.live = { block, offset, then };
    this.said.push({ block, from: offset, to: offset, at: this.tape });
    this.voice.play(block, offset);
    this.caption = block;
  }

  private wait(left: number, then: () => void) {
    this.timer = { left, then };
  }

  /** Your voice comes first: the reply stops where it is and goes back in line. */
  private interrupt(mode: Mode) {
    if (this.live) {
      this.queue.unshift({
        block: this.live.block,
        from: this.live.offset,
        landed: -1,
      });
    }
    this.halt();
    this.mode = mode;
  }

  private halt() {
    this.live = null;
    this.timer = null;
    this.voice.stop();
  }

  /** The microphone closes and the line moves up to where it left off. */
  private resume() {
    this.halt();
    if (this.queue.length) this.drain(0.6);
    else this.mode = 'idle';
  }

  private replay() {
    if (this.live && !this.paused) this.voice.play(this.live.block, this.live.offset);
  }

  // ── For React ──

  private stateOf(session: SessionId): SessionState {
    if (this.live?.block.speaker === session) return 'speaking';
    const place = this.queue.findIndex((w) => w.block.speaker === session);
    if (place >= 0) return this.queue[place].from > 0 ? 'paused' : place + 1;
    return this.working.has(session) ? 'working' : 'done';
  }

  private read(): Snapshot {
    const { mode, caption, live, paused } = this;
    // Between replies the finished one stays up. A new one starts empty.
    const offset = live && live.block === caption ? live.offset : Infinity;
    return {
      mode,
      caption,
      spoken: caption?.words.filter((w) => w.at <= offset).length ?? 0,
      sessions: {
        checkout: this.stateOf('checkout'),
        search: this.stateOf('search'),
        docs: this.stateOf('docs'),
      },
      screen: this.screen,
      elapsed: Math.floor(this.elapsed),
      typed: this.typed,
      busy: this.working.has(this.screen),
      paused,
      sound: this.voice.sound,
    };
  }

  private publish() {
    const next = this.read();
    const { caption, ...rest } = next;
    const key = JSON.stringify(rest);
    if (key === this.key && caption === this.snapshot.caption) return;
    this.key = key;
    this.snapshot = next;
    for (const listener of this.listeners) listener();
  }
}
