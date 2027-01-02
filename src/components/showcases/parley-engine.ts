import { CLIPS, CUES, type Clip, type ClipId, type CueId, type Span } from './parley-clips';

// One request to Claude Code by voice, over and over: you say "okay computer", your message and
// "send it", and Parley reads the answer aloud. Nothing here listens: your side is recorded too.

export type Speaker = 'you' | 'claude';

/** Something said without a break, by one speaker. */
export interface Line {
  speaker: Speaker;
  clip: Clip;
  text: string;
  /** It follows another line by the same speaker, so it needs no name of its own */
  follows?: boolean;
}

/** A line that has been said, or is being said, and where it starts on the tape. */
export interface Said {
  line: Line;
  at: number;
  to: number;
}

export type Mode = 'idle' | 'waking' | 'listening' | 'sending' | 'working' | 'speaking';
export type Sound = 'off' | 'loading' | 'on' | 'failed';

export interface Snapshot {
  mode: Mode;
  /** What is being said, or was said last */
  caption: Line | null;
  /** How many of the caption's words have been said */
  spoken: number;
  /** Seconds the microphone has been open */
  elapsed: number;
  /** Your message, while it sits in the prompt */
  typed: string;
  paused: boolean;
  sound: Sound;
}

const line = (speaker: Speaker, id: ClipId): Line => {
  const clip: Clip = CLIPS[id];
  return { speaker, clip, text: clip.words.map(([word]) => word).join(' ') };
};
const WAKE = line('you', 'wake');
const ASK = line('you', 'ask');
const SEND: Line = { ...line('you', 'send'), follows: true };
const ANSWER = line('claude', 'answer');

/** Each moment of the loop, in order: a line to say, or a number of seconds to wait */
const STEPS: { mode: Mode; say?: Line; wait?: number; typed?: boolean; cue?: CueId }[] = [
  { mode: 'idle', wait: 1.6 },
  { mode: 'waking', say: WAKE },
  { mode: 'listening', wait: 0.45, cue: 'wake' },
  { mode: 'listening', say: ASK },
  { mode: 'listening', wait: 0.5 },
  { mode: 'listening', say: SEND },
  { mode: 'sending', wait: 0.5 },
  { mode: 'sending', wait: 1.1, typed: true },
  { mode: 'working', wait: 2.4, cue: 'send' },
  { mode: 'speaking', say: ANSWER },
  { mode: 'idle', wait: 2.6, cue: 'done' },
];

/** Tape kept behind the playhead, seconds */
const MEMORY = 20;

/** Plays the recording, once the visitor turns sound on. */
class Voice {
  sound: Sound = 'off';
  private ctx?: AudioContext;
  private buffer?: AudioBuffer;
  private playing?: AudioBufferSourceNode;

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

  play({ clip }: Line, from: number) {
    this.stop();
    this.playing = this.start(clip, from);
  }

  cue(id: CueId) {
    this.start(CUES[id]);
  }

  stop() {
    this.playing?.stop();
    this.playing = undefined;
  }

  /** Follow the page: silent while its tab is hidden. */
  suspend(hidden: boolean) {
    void (hidden ? this.ctx?.suspend() : this.ctx?.resume());
  }

  close() {
    this.stop();
    void this.ctx?.close();
  }

  private start(span: Span, skip = 0) {
    if (this.sound !== 'on' || !this.ctx || !this.buffer) return;
    const source = this.ctx.createBufferSource();
    source.buffer = this.buffer;
    source.connect(this.ctx.destination);
    source.start(0, span.at + skip, span.length - skip);
    return source;
  }
}

export class ParleyLoop {
  /** Seconds of tape used. It stands still while nobody has anything to say. */
  tape = 0;
  said: Said[] = [];
  snapshot: Snapshot;

  private position = 0;
  /** Seconds into the current step */
  private at = 0;
  private elapsed = 0;
  private caption: Line | null = null;
  private voice = new Voice();
  private listeners = new Set<() => void>();
  private key = '';

  private paused = false;

  /** `still` holds it near the end of the answer, for anyone who would rather it didn't move. */
  constructor(still = false) {
    this.snapshot = this.read();
    if (!still) return;
    while (this.step.say !== ANSWER || this.at < ANSWER.clip.length * 0.9) this.tick(0.05);
    this.paused = true;
    this.snapshot = this.read();
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  getSnapshot = () => this.snapshot;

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

  tick(dt: number) {
    if (this.paused) return;
    const { mode, say, wait } = this.step;
    this.at += dt;
    if (mode !== 'idle' && mode !== 'working') this.tape += dt;
    if (mode === 'listening') this.elapsed += dt;
    const length = say ? say.clip.length : wait!;
    if (say) this.said.at(-1)!.to = Math.min(this.at, length);
    if (this.at >= length) this.next();

    while (this.said[0] && this.said[0].at + this.said[0].to < this.tape - MEMORY) this.said.shift();
    this.publish();
  }

  private get step() {
    return STEPS[this.position];
  }

  private next() {
    this.position = (this.position + 1) % STEPS.length;
    this.at = 0;
    const { say, cue } = this.step;
    if (this.position === 0) {
      this.caption = null;
      this.elapsed = 0;
    }
    if (cue) this.voice.cue(cue);
    if (!say) return;
    this.said.push({ line: say, at: this.tape, to: 0 });
    this.voice.play(say, 0);
    // "Send it" is a command, so your message stays up
    if (say !== SEND) this.caption = say;
  }

  private replay() {
    const { say } = this.step;
    if (say && !this.paused) this.voice.play(say, this.at);
  }

  private read(): Snapshot {
    const { caption, step } = this;
    const offset = step.say && step.say === caption ? this.at : Infinity;
    return {
      mode: step.mode,
      caption,
      spoken: caption?.clip.words.filter(([, at]) => at <= offset).length ?? 0,
      elapsed: Math.floor(this.elapsed),
      typed: step.typed ? ASK.text : '',
      paused: this.paused,
      sound: this.voice.sound,
    };
  }

  private publish() {
    const next = this.read();
    const key = JSON.stringify({ ...next, caption: next.caption?.text });
    if (key === this.key) return;
    this.key = key;
    this.snapshot = next;
    for (const listener of this.listeners) listener();
  }
}
