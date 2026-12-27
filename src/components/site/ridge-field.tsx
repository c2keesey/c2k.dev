import {
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';

import type { CommitsResponse } from '@/hooks/use-commits';
import { BREAK, LINES, LineLayout, type Opening } from '@/lib/ridgelines';
import { scramble } from '@/lib/scramble';
import { cn } from '@/lib/utils';
import { PanelContext } from './scramble';

// The home page's structure: one line for each hour of the past week, newest at
// the top. Left to right is the hour itself, :00 to :59, and the line rises at the
// minute a commit landed, thicker for more of them. Lines move down as they age
// and break at seven days. Anything marked `data-opening` is something the lines
// make room for, and so are the day names and the readout under the pointer.

const HOUR = 3_600_000;
const ZONE = 'America/Los_Angeles';

/** Where the newest line starts, below the nav */
const TOP = 44;
const LENS = { width: 236, height: 56 };
const DAY_LABEL = { width: 92, height: 14 };
/** Commits at one spot that make the thickest line */
const FULL = 10;

interface Hour {
  /** Hours since the epoch */
  hour: number;
  count: number;
  /** Commits by repo name; private ones under '' */
  repos: Map<string, number>;
  /** Commits felt at each sample along the line, or null when flat */
  crowd: Float32Array | null;
  /** 0 flat, 1 fully risen */
  risen: number;
}

function byHour(data: CommitsResponse | null | undefined): Map<number, Hour> {
  const hours = new Map<number, Hour>();
  for (const [minute, name] of data?.commits ?? []) {
    const hour = Math.floor(minute / 60);
    const line = hours.get(hour) ?? { hour, count: 0, repos: new Map(), crowd: null, risen: 0 };
    const repo = name < 0 ? '' : data!.names[name];
    line.count++;
    line.repos.set(repo, (line.repos.get(repo) ?? 0) + 1);
    hours.set(hour, line);
  }
  return hours;
}

type Rgb = [number, number, number];
interface Palette {
  ground: string;
  line: Rgb;
  lineAlpha: number;
  stops: [Rgb, Rgb, Rgb];
}

const rgba = ([r, g, b]: Rgb, a: number) => `rgba(${r | 0},${g | 0},${b | 0},${a.toFixed(3)})`;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const easeOut = (t: number) => 1 - (1 - clamp(t, 0, 1)) ** 4;

function readPalette(): Palette {
  const css = getComputedStyle(document.documentElement);
  const hex = (name: string): Rgb => {
    const n = parseInt(css.getPropertyValue(name).trim().slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  return {
    ground: css.getPropertyValue('--bg').trim(),
    line: hex('--text'),
    lineAlpha: document.documentElement.dataset.theme === 'warm' ? 0.26 : 0.19,
    stops: [hex('--purple'), hex('--pink'), hex('--orange')],
  };
}

/** Purple when new, orange by the time it breaks */
function sunset({ stops }: Palette, age: number): Rgb {
  const t = clamp(age, 0, 1) ** 0.72 * 2;
  const [a, b] = t < 1 ? [stops[0], stops[1]] : [stops[1], stops[2]];
  const f = t < 1 ? t : t - 1;
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}

const dayFormat = new Intl.DateTimeFormat('en-US', { timeZone: ZONE, weekday: 'short', day: 'numeric' });
const hourFormat = new Intl.DateTimeFormat('en-US', { timeZone: ZONE, hour: 'numeric' });
const weekdayFormat = new Intl.DateTimeFormat('en-US', { timeZone: ZONE, weekday: 'long' });
const dayName = (hour: number) => {
  const parts = dayFormat.formatToParts(hour * HOUR);
  const part = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${part('weekday')} ${part('day')}`;
};

const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

function describe(hour: number, line: Hour | undefined) {
  const when = `${weekdayFormat.format(hour * HOUR)}, ${hourFormat.format(hour * HOUR)}`;
  if (!line) return { when, what: 'no commits', where: '' };
  const named = [...line.repos].filter(([name]) => name).sort((a, b) => b[1] - a[1]);
  const hidden = line.repos.get('') ?? 0;
  const where = named.slice(0, 2).map(([name, n]) => `${name} ${n}`);
  const rest = named.slice(2).reduce((sum, [, n]) => sum + n, 0);
  if (rest) where.push(`other ${rest}`);
  if (hidden) where.push(`private ${hidden}`);
  return { when, what: plural(line.count, 'commit'), where: where.join(' · ') };
}

/** Height of a ridge for a crowd of commits, 0 to 1, easing out of the flat line */
const rise = (n: number) => (Math.sqrt(Math.min(n, FULL * 1.3) / (FULL * 1.3)) * n) / (n + 0.12);

/** The smaller of two heights, without a corner where they meet */
const softMin = (a: number, b: number) => a / (1 + (a / b) ** 4) ** 0.25;

/** Repeatable noise, so a broken line keeps its pieces from frame to frame */
function noise(seed: number) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

class RidgeField {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly still = window.matchMedia('(prefers-reduced-motion: reduce)');
  private layout: LineLayout | null = null;
  private palette = readPalette();
  private width = 0;
  private height = 0;
  /** Pixels between samples along a line */
  private step = 5;
  private hours = new Map<number, Hour>();
  private data: CommitsResponse | null = null;
  private content: (Opening & { to: [top: number, bottom: number] })[] = [];
  private days: Opening[] = [];
  private midnights = new Set<number>();
  private daysFor = 0;
  private settledAt = -1;
  private dirty = true;
  private openedAt = 0;
  private lens: Opening & { target: number; hour: number | null } = {
    left: 0, right: 0, top: 0, bottom: 0, split: 0, open: 0, reach: 150, target: 0, hour: null,
  };
  private lensAt = { x: 0, y: 0 };
  private frame = 0;
  private minute?: ReturnType<typeof setTimeout>;
  private running = false;
  private readonly sizes = new ResizeObserver(() => this.measure());
  private readonly cleanups: (() => void)[] = [];

  constructor(
    private readonly root: HTMLElement,
    private readonly canvas: HTMLCanvasElement,
    private readonly labels: HTMLElement,
    private readonly readout: HTMLElement,
    private readonly scroller: HTMLElement,
  ) {
    this.ctx = canvas.getContext('2d')!;

    this.sizes.observe(root);

    const theme = new MutationObserver(() => {
      this.palette = readPalette();
      this.redraw();
    });
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

    const wake = () => this.redraw();
    this.still.addEventListener('change', wake);
    document.addEventListener('visibilitychange', wake);
    this.cleanups.push(
      () => this.sizes.disconnect(),
      () => theme.disconnect(),
      () => this.still.removeEventListener('change', wake),
      () => document.removeEventListener('visibilitychange', wake),
    );
  }

  /** Play while the panel is on screen, opening the lines afresh each time it is shown. */
  play() {
    this.running = true;
    this.openedAt = performance.now();
    for (const line of this.hours.values()) line.risen = 0;
    this.measure();
  }

  pause() {
    this.running = false;
    cancelAnimationFrame(this.frame);
    clearTimeout(this.minute);
  }

  destroy() {
    this.pause();
    this.cleanups.forEach((stop) => stop());
  }

  setData(data: CommitsResponse | null) {
    this.data = data;
    const before = this.hours;
    this.hours = byHour(data);
    for (const line of this.hours.values()) {
      const last = before.get(line.hour);
      // A line that only just gained a commit rises from where it was
      if (last) line.risen = last.count === line.count ? last.risen : Math.min(last.risen, 0.6);
    }
    this.crowd();
    // The reading can bring new content with it
    this.measure();
  }

  /** The hour under a point, or null over something the lines go around */
  point(x: number, y: number): number | null {
    if (!this.layout) return null;
    const now = Math.floor(Date.now() / HOUR);
    const line = this.layout.nearest(x, y);
    if (line >= BREAK) return null;
    this.lensAt = { x, y };
    return now - line;
  }

  /** Bring an hour chosen from the keyboard into view */
  reach(hour: number) {
    if (!this.layout) return;
    const line = Math.floor(Date.now() / HOUR) - hour;
    // Wherever along the line there is most room
    const spots = [0.5, 0.25, 0.75, 0.88].map((f) => f * this.width);
    const room = (x: number) => this.layout!.restAt(line + 1, x) - this.layout!.restAt(line, x);
    const x = spots.reduce((best, spot) => (room(spot) > room(best) + 2 ? spot : best));
    this.lensAt = { x, y: this.layout.restAt(line + 0.5, x) };
    this.scroller.scrollTo({ top: this.lensAt.y - this.scroller.clientHeight / 2 });
  }

  focus(hour: number | null) {
    this.lens.target = hour === null ? 0 : 1;
    if (hour !== null) this.lens.hour = hour;
    this.redraw();
  }

  private redraw() {
    this.dirty = true;
    cancelAnimationFrame(this.frame);
    clearTimeout(this.minute);
    if (this.running && !document.hidden) this.frame = requestAnimationFrame(this.tick);
  }

  private get spacing() {
    return (this.height - TOP) / LINES;
  }
  /** Height of the tallest ridge */
  private get tallest() {
    return clamp(this.spacing * 7.4, 30, 84);
  }

  private measure() {
    const box = this.root.getBoundingClientRect();
    const width = Math.round(box.width);
    const height = Math.round(box.height);
    if (!width || !height) return;

    const resized = width !== this.width || height !== this.height;
    if (resized) {
      this.width = width;
      this.height = height;
      this.step = width < 700 ? 3 : 5;
      // Phones refuse a canvas much past sixteen million pixels
      const density = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(15e6 / (width * height)));
      this.canvas.width = Math.round(width * density);
      this.canvas.height = Math.round(height * density);
      this.ctx.setTransform(this.canvas.width / width, 0, 0, this.canvas.height / height, 0, 0);
      this.layout = new LineLayout(width, height, TOP);
      this.crowd();
    }

    const reach = clamp(width * 0.17, 70, 260);
    this.content = [...this.root.querySelectorAll('[data-opening]')].map((el, i) => {
      this.sizes.observe(el);
      const r = el.getBoundingClientRect();
      // Content that changes length says where it ends now; the split stays put
      const end = el.querySelector('[data-opening-end]');
      if (end) this.sizes.observe(end);
      const to: [number, number] = [
        r.top - box.top - 20,
        (end ?? el).getBoundingClientRect().bottom - box.top + 20,
      ];
      const was = this.content[i];
      return {
        left: r.left - box.left - 22,
        right: r.right - box.left + 22,
        top: was && was.open > 0 && !resized ? was.top : to[0],
        bottom: was && was.open > 0 && !resized ? was.bottom : to[1],
        to,
        split: this.layout!.evenAge((r.top + r.bottom) / 2 - box.top),
        open: was?.open ?? 0,
        reach,
      };
    });
    this.daysFor = 0;
    this.redraw();
  }

  /** How many commits are felt at each point along each line */
  private crowd() {
    if (!this.width) return;
    const samples = Math.ceil(this.width / this.step) + 1;
    const sigma = clamp(this.width * 0.0115, 5.5, 18) / this.step;
    for (const line of this.hours.values()) line.crowd = new Float32Array(samples);
    for (const [minute] of this.data?.commits ?? []) {
      const { crowd } = this.hours.get(Math.floor(minute / 60))!;
      const center = (((minute % 60) + 0.5) / 60) * (samples - 1);
      const from = Math.max(0, Math.floor(center - sigma * 3.5));
      const to = Math.min(samples - 1, Math.ceil(center + sigma * 3.5));
      for (let i = from; i <= to; i++) crowd![i] += Math.exp(-(((i - center) / sigma) ** 2) / 2);
    }
  }

  /** Name each day beside its own lines, clear of the page's content */
  private nameDays(now: number, phase: number) {
    const spans: { name: string; from: number; to: number; count: number }[] = [];
    this.midnights.clear();
    for (let line = 0; line < BREAK; line++) {
      const hour = now - line;
      const name = dayName(hour);
      let span = spans.at(-1);
      if (span?.name !== name) {
        if (span) this.midnights.add(hour + 1);
        span = { name, from: line, to: line, count: 0 };
        spans.push(span);
      }
      span.to = line + 1;
      span.count += this.hours.get(hour)?.count ?? 0;
    }

    this.layout!.settle(this.content, [], phase);
    const right = this.width - (this.width < 700 ? 14 : 28);
    const placed: Opening[] = [];
    // Out beside an opening the lines are still closing up; stay off that seam
    const left = right - DAY_LABEL.width;
    const middle = (left + right) / 2;
    const seams = this.content
      .filter((o) => o.right < left)
      .map((o) => {
        const lip = Math.ceil(o.split - phase);
        const over = [left - 60, left, right].map((x) => this.layout!.at(lip - 1, x));
        const under = [left - 60, left, right].map((x) => this.layout!.at(lip, x));
        return {
          split: o.split,
          left,
          right: this.width,
          top: Math.min(...over) - 10,
          bottom: Math.max(...under) + 12,
          // The part that is clear all the way across the name
          clear: [Math.max(over[1], over[2]) + 18, Math.min(under[1], under[2]) - 18],
        };
      });
    this.labels.replaceChildren(
      ...spans.flatMap(({ name, from, to, count }) => {
        if (to - from < 5) return [];
        const y = this.layout!.restAt((from + to) / 2, middle);
        // A day whose lines part widely here has its name in the space between them
        const between = seams.find((o) => o.split > from && o.split < to && o.clear[0] < o.clear[1]);
        const inside = between && {
          left,
          top: clamp(y, between.clear[0], between.clear[1]) - DAY_LABEL.height / 2,
        };
        const clear = !inside && this.clearSpot(
          { left, right, width: DAY_LABEL.width, height: DAY_LABEL.height, y },
          [...this.content, ...seams, ...placed],
        );
        const spot = inside || clear;
        if (!spot) return [];
        if (clear) {
          const split = this.layout!.ageAt(middle, (clear.top + clear.bottom) / 2);
          const above = this.headroom(now - Math.ceil(split - phase), left, right);
          placed.push({
            ...clear,
            bottom: clear.bottom + above * 0.8,
            left: left - 8,
            right: this.width,
            split,
            open: 1,
            reach: 90,
          });
        }
        const el = document.createElement('span');
        el.className = 'absolute flex items-center justify-end gap-2 leading-none whitespace-nowrap';
        el.style.cssText = `left:${spot.left}px;top:${spot.top}px;width:${DAY_LABEL.width}px;height:${DAY_LABEL.height}px`;
        const total = document.createElement('span');
        total.className = 'text-fg-tertiary';
        total.textContent = this.data ? String(count) : '';
        el.append(name, total);
        return [el];
      }),
    );
    this.days = placed;
  }

  /** Slide a box up or down until it is clear of `others`, or give up. */
  private clearSpot(
    box: { left: number; right: number; width: number; height: number; y: number },
    others: Pick<Opening, 'left' | 'right' | 'top' | 'bottom'>[],
    within = 90,
  ) {
    const fits = (y: number) =>
      y - box.height / 2 > TOP &&
      y + box.height / 2 < this.height &&
      !others.some(
        (o) =>
          o.right > box.left && o.left < box.right &&
          o.bottom + 6 > y - box.height / 2 && o.top - 6 < y + box.height / 2,
      );
    const tries = [
      box.y,
      ...others.flatMap((o) => [o.top - 7 - box.height / 2, o.bottom + 7 + box.height / 2]),
    ]
      .filter((y) => Math.abs(y - box.y) < within && fits(y))
      .sort((a, b) => Math.abs(a - box.y) - Math.abs(b - box.y));
    if (!tries.length) return null;
    return { left: box.left, right: box.right, top: tries[0] - box.height / 2, bottom: tries[0] + box.height / 2 };
  }

  /** How far the ridges from `hour` down reach up toward a box above them */
  private headroom(hour: number, left: number, right: number) {
    let most = 0;
    for (let k = 0; k < 5; k++) {
      const crowd = this.hours.get(hour - k)?.crowd;
      if (!crowd) continue;
      for (let i = Math.floor(left / this.step); i * this.step < right && i < crowd.length; i++) {
        most = Math.max(most, this.tallest * rise(crowd[i]) * 0.75 - k * 5);
      }
    }
    return Math.min(most, 30);
  }

  private moveLens(phase: number, still: boolean) {
    const { lens, lensAt } = this;
    const before = lens.open;
    lens.open = still ? lens.target : lens.open + (lens.target - lens.open) * 0.2;
    if (Math.abs(lens.target - lens.open) < 0.005) lens.open = lens.target;

    if (lens.target && lens.hour !== null) {
      const age = Math.floor(Date.now() / HOUR) - lens.hour + phase;
      const left = clamp(lensAt.x - LENS.width / 2, 12, this.width - LENS.width - 12);
      const right = left + LENS.width;
      const height = LENS.height + this.headroom(lens.hour, left, right);
      const box = { left, right, width: LENS.width, height, y: lensAt.y };
      const spot = this.clearSpot(box, this.content, 200) ??
        this.clearSpot({ ...box, height: LENS.height }, this.content, 200) ?? {
          ...box, top: box.y - height / 2, bottom: box.y + height / 2,
        };
      // The readout sits on its own line, or hangs under it when pushed below
      const under = (spot.top + spot.bottom) / 2 > lensAt.y + 20;
      const to = { ...spot, split: age + (under ? 0.5 : -0.5) };
      // Jump while shut, follow the pointer while open
      const follow = still || before < 0.05 ? 1 : 0.24;
      for (const side of ['left', 'right', 'top', 'bottom', 'split'] as const) {
        lens[side] += (to[side] - lens[side]) * follow;
      }
    }
    this.readout.style.transform = `translate(${lens.left}px, ${lens.top}px)`;
    this.readout.style.opacity = String(clamp(lens.open * 1.6 - 0.6, 0, 1));
    return before !== lens.open || lens.open > 0;
  }

  private tick = (time: number) => {
    const layout = this.layout;
    if (!layout) return;
    const still = this.still.matches;
    const now = Math.floor(Date.now() / HOUR);
    const phase = (Date.now() % HOUR) / HOUR;

    // The lines part from the top of the page down
    const since = time - this.openedAt;
    let opening = false;
    this.content.forEach((o, i) => {
      const open = still ? 1 : easeOut((since - 80 - i * 130) / 1100);
      if (open !== o.open) opening = true;
      o.open = open;
      // Close in, or give way, when what is inside changes length
      for (const [k, side] of (['top', 'bottom'] as const).entries()) {
        const off = o.to[k] - o[side];
        if (off === 0) continue;
        o[side] = still || Math.abs(off) < 0.3 ? o.to[k] : o[side] + off * 0.09;
        opening = true;
      }
    });

    if (this.daysFor !== now) {
      const shut = this.content.map((o) => o.open);
      for (const o of this.content) o.open = 1;
      this.nameDays(now, phase);
      this.content.forEach((o, i) => (o.open = shut[i]));
      this.daysFor = now;
      this.dirty = true;
    }
    if (this.dirty || opening || Math.abs(phase - this.settledAt) > 0.002) {
      layout.settle(this.content, this.days, phase);
      this.settledAt = phase;
      this.dirty = false;
    }
    if (this.moveLens(phase, still)) layout.focus(this.lens);

    this.draw(time, since, now, phase, still);
    if (!still) this.frame = requestAnimationFrame(this.tick);
    // Even held still, the hour goes on
    else this.minute = setTimeout(() => this.redraw(), 60_000);
  };

  private draw(time: number, since: number, now: number, phase: number, still: boolean) {
    const { ctx, width, height, palette, step } = this;
    const layout = this.layout!;
    const t = still ? 0 : time / 1000;

    // The canvas is as tall as the page so it scrolls with the words; only the
    // part near the screen is drawn.
    const top = still ? 0 : Math.max(0, this.scroller.scrollTop - 240);
    const bottom = still ? height : Math.min(height, this.scroller.scrollTop + this.scroller.clientHeight + 240);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, top, width, bottom - top);
    ctx.clip();
    ctx.clearRect(0, top, width, bottom - top);

    const { spacing, tallest } = this;
    // Sets: every so often one rolls down the page to the break
    const set = still ? -99 : ((t / 17) % 1) * (LINES + 50) - 20;
    const picked = this.lens.open > 0.02 ? this.lens.hour : null;
    let pen: { x: number; y: number } | null = null;

    for (let line = 0; line < LINES; line++) {
      const y = layout.at(line, width / 2);
      const yl = layout.at(line, 0);
      const yr = layout.at(line, width);
      if (Math.max(y, yl, yr) < top - 420 || Math.min(y, yl, yr) > bottom + 420) continue;

      const age = line + phase;
      const hour = now - line;
      const data = this.hours.get(hour);
      const swell = Math.exp(-(((age - set) / 8) ** 2));
      const isPicked = hour === picked;
      ctx.globalAlpha = layout.presence(age);
      if (ctx.globalAlpha === 0) continue;

      if (data && data.risen < 1) {
        // The week plays back in order: oldest hours first
        const due = still || since > 3000 || since - 350 > (1 - age / LINES) * 1300;
        if (still) data.risen = 1;
        else if (due) data.risen = Math.min(1, data.risen + (1.004 - data.risen) * 0.075);
      }

      // Room between this line and the next, measured where it is asked for
      const room = (x: number) => clamp((layout.at(line + 1, x) - layout.at(line, x)) / spacing, 0.25, 1.1);
      const sway = (x: number) =>
        still ? 0 : (0.9 + 1.6 * swell) * Math.sin(x * 0.0052 + age * 0.3 - t * 0.75) * Math.min(1, room(x));

      if (age >= BREAK) {
        this.drawFoam(line, age, hour, data, tallest, t, swell);
        continue;
      }

      // The line itself. This hour's is only as long as the hour so far.
      const drawn = still ? 1 : easeOut((since - line * 3.2) / 900);
      const end = Math.min(line === 0 ? phase * width : width, drawn * width);
      const strong = this.midnights.has(hour);
      ctx.beginPath();
      for (let x = 0; ; x = Math.min(x + step * 2, end)) {
        const py = layout.at(line, x) + sway(x);
        if (x === 0) ctx.moveTo(x, py);
        else ctx.lineTo(x, py);
        if (x >= end) break;
      }
      ctx.lineWidth = isPicked ? 1.4 : strong ? 1.1 : 0.8;
      ctx.strokeStyle = isPicked
        ? rgba(sunset(palette, age / BREAK), 0.95 * this.lens.open)
        : rgba(palette.line, palette.lineAlpha * (strong ? 2.1 : 1) * (1 + 0.5 * swell));
      ctx.stroke();

      if (data?.crowd && data.risen > 0) {
        this.drawRidges(line, age, data, tallest, t, swell, isPicked, room, sway);
      }
      if (line === 0 && drawn >= 1) {
        const n = data?.crowd?.[Math.round(end / step)] ?? 0;
        pen = { x: end, y: layout.at(0, end) + sway(end) - tallest * rise(n) * room(end) ** 0.8 * (data?.risen ?? 0) };
      }
    }
    ctx.globalAlpha = 1;
    if (pen) this.drawPen(pen.x, pen.y, t);
    ctx.restore();
  }

  private drawRidges(
    line: number,
    age: number,
    { crowd, risen, hour }: Hour,
    tallest: number,
    t: number,
    swell: number,
    picked: boolean,
    room: (x: number) => number,
    sway: (x: number) => number,
  ) {
    const { ctx, palette, step, width } = this;
    const layout = this.layout!;
    const color = sunset(palette, age / BREAK);
    // In its last hours a ridge leans over, about to break
    const lean = clamp((age - (BREAK - 30)) / 30, 0, 1) ** 2 * 1.5;
    // A ridge stops short of whatever is in the opening above it
    const floors = [
      ...this.content.map((o) => ({ o, y: o.bottom - 12 })),
      ...this.days.map((o) => ({ o, y: o.top + DAY_LABEL.height + 3 })),
      { o: this.lens, y: this.lens.top + LENS.height + 3 },
    ].filter(({ o }) => o.split < age && o.open > 0.3);
    const ceiling = (x: number) => {
      let most = Infinity;
      for (const { o, y } of floors) {
        const beside = Math.max(o.left - x, x - o.right, 0);
        if (beside < 60) most = Math.min(most, layout.at(line, x) - y + beside * 2);
      }
      return Math.max(1, most);
    };
    const xs: number[] = [];
    const ys: number[] = [];
    const bases: number[] = [];
    const weights: number[] = [];

    const flush = () => {
      const n = xs.length;
      if (n > 2) {
        // Nearer lines hide the ones behind them
        ctx.beginPath();
        ctx.moveTo(xs[0], bases[0] + 1);
        for (let i = 0; i < n; i++) ctx.lineTo(xs[i], ys[i]);
        for (let i = n - 1; i >= 0; i--) ctx.lineTo(i * step + xs[0], bases[i] + 1);
        ctx.closePath();
        ctx.fillStyle = palette.ground;
        ctx.fill();
        const wash = ctx.createLinearGradient(0, Math.min(...ys), 0, Math.max(...bases));
        wash.addColorStop(0, rgba(color, 0.17 + 0.12 * swell));
        wash.addColorStop(1, rgba(color, 0));
        ctx.fillStyle = wash;
        ctx.fill();
        // The stroke is a shape, so it can swell and taper
        ctx.beginPath();
        ctx.moveTo(xs[0], ys[0]);
        for (let i = 1; i < n; i++) ctx.lineTo(xs[i], ys[i] - weights[i] / 2);
        for (let i = n - 1; i > 0; i--) ctx.lineTo(xs[i], ys[i] + weights[i] / 2);
        ctx.closePath();
        ctx.fillStyle = rgba(color, picked ? 1 : 0.86 + 0.14 * swell);
        ctx.fill();
      }
      xs.length = ys.length = bases.length = weights.length = 0;
    };

    for (let i = 0; i < crowd!.length; i++) {
      const n = crowd![i];
      if (n < 0.012) {
        flush();
        continue;
      }
      const x = Math.min(i * step, width);
      const base = layout.at(line, x) + sway(x);
      const slope = (layout.at(line, x + 6) - layout.at(line, x - 6)) / 12;
      const breath = 1 + 0.2 * swell + (t ? 0.07 * Math.sin(t * 0.9 + hour * 1.7 + x * 0.013) : 0);
      const full = (tallest * rise(n) * room(x) ** 0.8 * risen * breath) / (1 + 2 * slope * slope);
      const up = full > 1 ? softMin(full, ceiling(x)) : full;
      const ripple = t ? 0.05 * up * Math.sin(x * 0.11 - t * 2.1 + hour) : 0;
      xs.push(x + up * lean);
      ys.push(base - up - ripple);
      bases.push(base);
      weights.push((0.9 * Math.min(1, n * 4) + (3.1 * Math.min(n, FULL)) / FULL) * risen);
    }
    flush();
  }

  /** Past seven days a line is in pieces, and there are fewer of them every hour. */
  private drawFoam(
    line: number,
    age: number,
    hour: number,
    data: Hour | undefined,
    tallest: number,
    t: number,
    swell: number,
  ) {
    const { ctx, palette, step, width } = this;
    const layout = this.layout!;
    const gone = (age - BREAK) / (LINES - BREAK);
    const random = noise(hour);
    const color = sunset(palette, 1);
    for (let x = random() * 40; x < width; ) {
      const length = 2 + random() * (4 + 26 * (1 - gone) ** 1.5);
      const drift = random() - 0.5;
      const beat = random() * 6.28;
      const n = data?.crowd?.[Math.round(x / step)] ?? 0;
      const up = tallest * Math.sqrt(Math.min(n, FULL) / FULL) * (1 - gone) * (data?.risen ?? 0);
      const bob = t ? Math.sin(t * 0.8 + beat) * (1.2 + 3 * swell) : 0;
      const y = layout.at(line, x) - up * (0.4 + random() * 0.6) + drift * gone * 22 + bob;
      const loud = n > 0.15;
      ctx.fillStyle = loud
        ? rgba(color, 0.85 * (1 - gone) ** 0.7)
        : rgba(palette.line, palette.lineAlpha * 1.7 * (1 - gone) ** 1.2 * (1 + swell));
      ctx.fillRect(x + drift * gone * 14, y, length, loud ? 1 + (2.2 * Math.min(n, FULL)) / FULL : 0.9);
      x += length + 3 + random() * (6 + 80 * gone ** 1.6);
    }
  }

  /** Where this hour's line is being written, right now */
  private drawPen(x: number, y: number, t: number) {
    const { ctx, palette } = this;
    const beat = t ? 0.5 + 0.5 * Math.sin(t * 2.4) : 0.5;
    const glow = ctx.createRadialGradient(x, y, 0, x, y, 13);
    glow.addColorStop(0, rgba(palette.stops[0], 0.35 + 0.25 * beat));
    glow.addColorStop(1, rgba(palette.stops[0], 0));
    ctx.fillStyle = glow;
    ctx.fillRect(x - 13, y - 13, 26, 26);
    ctx.fillStyle = rgba(palette.stops[0], 1);
    ctx.beginPath();
    ctx.arc(x, y, 2.4, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** The page's lines, with `children` held in the openings between them. */
export function Ridgelines({
  commits,
  className,
  children,
}: {
  commits: CommitsResponse | null | undefined;
  className?: string;
  children: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const readout = useRef<HTMLDivElement>(null);
  const what = useRef<HTMLSpanElement>(null);
  const field = useRef<RidgeField>(null);
  const { active } = useContext(PanelContext);
  const [hour, setHour] = useState<number | null>(null);

  useEffect(() => {
    const f = new RidgeField(
      root.current!,
      canvas.current!,
      labels.current!,
      readout.current!,
      root.current!.closest('section')!,
    );
    field.current = f;
    return () => f.destroy();
  }, []);

  useEffect(() => {
    if (active) field.current!.play();
    else field.current!.pause();
  }, [active]);

  useEffect(() => field.current!.setData(commits ?? null), [commits]);
  useEffect(() => field.current!.focus(commits ? hour : null), [hour, commits]);

  const hours = useMemo(() => byHour(commits), [commits]);
  const shown = useMemo(() => {
    if (hour === null) return null;
    return commits ? describe(hour, hours.get(hour)) : null;
  }, [hour, hours, commits]);
  // Fade out with the last hour still in it
  const last = useRef(shown);
  if (shown) last.current = shown;
  const text = shown ?? last.current;

  useEffect(() => {
    if (text) return scramble(what.current!, text.what, { duration: 320 });
  }, [text]);

  const at = (e: PointerEvent) => {
    if ((e.target as Element).closest('[data-opening]')) return setHour(null);
    const box = root.current!.getBoundingClientRect();
    setHour(field.current!.point(e.clientX - box.left, e.clientY - box.top));
  };

  const onKeyDown = (e: KeyboardEvent) => {
    const now = Math.floor(Date.now() / HOUR);
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1, PageDown: 24, PageUp: -24 }[e.key];
    if (e.key === 'Escape') setHour(null);
    if (step === undefined) return;
    e.preventDefault();
    const line = hour === null ? 0 : clamp(now - hour + step, 0, BREAK - 1);
    field.current!.reach(now - line);
    setHour(now - line);
  };

  return (
    <div
      ref={root}
      className={cn('relative isolate overflow-hidden', className)}
      onPointerMove={(e) => e.pointerType === 'mouse' && at(e)}
      onPointerLeave={(e) => e.pointerType === 'mouse' && setHour(null)}
      onClick={(e) => (e.nativeEvent as globalThis.PointerEvent).pointerType !== 'mouse' && at(e as unknown as PointerEvent)}
    >
      <canvas ref={canvas} aria-hidden="true" className="pointer-events-none absolute inset-0 -z-1 size-full" />
      <div
        role="slider"
        tabIndex={0}
        aria-label="Commits by hour, past seven days"
        aria-orientation="vertical"
        aria-valuemin={0}
        aria-valuemax={BREAK - 1}
        aria-valuenow={hour === null ? 0 : clamp(Math.floor(Date.now() / HOUR) - hour, 0, BREAK - 1)}
        aria-valuetext={text ? `${text.when}: ${text.what}` : 'Use the arrow keys to open an hour'}
        onKeyDown={onKeyDown}
        onBlur={() => setHour(null)}
        className="absolute inset-0 outline-none"
      />
      <div
        ref={labels}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 font-mono text-[0.65rem] tracking-[0.04em] text-fg-quaternary uppercase"
      />
      <div
        ref={readout}
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-0 flex flex-col justify-center gap-1 text-center font-mono opacity-0"
        style={LENS}
      >
        <span className="text-[0.65rem] text-fg-tertiary">{text?.when}</span>
        <span ref={what} className="text-[0.85rem] font-medium text-foreground" />
        <span className="truncate text-[0.65rem] text-fg-tertiary">{text?.where}</span>
      </div>
      {children}
    </div>
  );
}
