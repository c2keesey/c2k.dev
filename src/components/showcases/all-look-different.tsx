import { useEffect, useRef, useState, type CSSProperties } from 'react';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { toInk } from '@/lib/network';
import { cn } from '@/lib/utils';
import { ShowcaseHeader, ShowcaseLink, ShowcaseTagline } from './kit';

// A five-traveller spot check, playable right here. Faces and photos come live
// from the full game, so this never drifts from the real pool or its credits.
const GAME = 'https://alllookdifferent.c2k.page';
const ROUND = 5;

type Nation = 'british' | 'german' | 'french';

interface Face {
  id: string;
  nationality: Nation;
  name: string;
  born: number;
  image: string;
  author: string;
  license: string;
  source: string;
}

const TINT = '245, 158, 11';

const NATIONS: Record<Nation, { label: string; tint: string }> = {
  british: { label: 'British', tint: '139, 92, 246' },
  german: { label: 'German', tint: '16, 185, 129' },
  french: { label: 'French', tint: '239, 68, 68' },
};
/** A nation's color, and the same to read on a light page */
const dye = (nation: Nation) =>
  ({ '--ink': NATIONS[nation].tint, '--on-white': toInk(NATIONS[nation].tint) }) as CSSProperties;
const NATION_IDS = Object.keys(NATIONS) as Nation[];

const VERDICTS = [
  'None. They all look the same to you, then.',
  'One. Guessing would do about as well.',
  'Two. Roughly what guessing gets you.',
  'Three. Better than guessing.',
  'Four. Sharp eyes.',
  'All five. Try the full eighteen.',
];

function shuffle<T>(items: T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** At least one of each nation, the rest at random, so no round is all one country. */
function deal(faces: Face[]): Face[] {
  const firsts = NATION_IDS.map((n) => shuffle(faces.filter((f) => f.nationality === n))[0]);
  const rest = shuffle(faces.filter((f) => !firsts.includes(f))).slice(0, ROUND - firsts.length);
  return shuffle([...firsts, ...rest]);
}

interface Game {
  phase: 'intro' | 'asking' | 'stamped' | 'done';
  /** The start button is waiting on the face list, or the last try failed */
  desk: 'ready' | 'opening' | 'failed';
  round: Face[];
  index: number;
  right: number;
  stamp: { nation: Nation; ok: boolean; tilt: string } | null;
}

function useSpotCheck() {
  const [game, setGame] = useState<Game>({
    phase: 'intro',
    desk: 'ready',
    round: [],
    index: 0,
    right: 0,
    stamp: null,
  });
  const pool = useRef<Face[]>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      clearTimeout(timer.current);
    };
  }, []);

  // Fetch the next photo early, so it is there when the desk turns over
  const next = game.round[game.index + 1];
  useEffect(() => {
    if (next) new Image().src = `${GAME}/${next.image}`;
  }, [next]);

  async function begin() {
    setGame((g) => ({ ...g, desk: 'opening' }));
    try {
      if (!pool.current) {
        const res = await fetch(`${GAME}/faces.json`);
        if (!res.ok) throw new Error(String(res.status));
        pool.current = (await res.json()) as Face[];
      }
      const round = deal(pool.current);
      if (live.current) {
        setGame({ phase: 'asking', desk: 'ready', round, index: 0, right: 0, stamp: null });
      }
    } catch {
      if (live.current) setGame((g) => ({ ...g, desk: 'failed' }));
    }
  }

  function stamp(nation: Nation) {
    if (game.phase !== 'asking') return;
    const ok = nation === game.round[game.index].nationality;
    setGame((g) => ({
      ...g,
      phase: 'stamped',
      right: g.right + (ok ? 1 : 0),
      stamp: { nation, ok, tilt: `${(Math.random() * 22 - 11).toFixed(1)}deg` },
    }));
    // A miss stays up longer, so there is time to read who it was
    timer.current = setTimeout(
      () =>
        setGame((g) =>
          g.index + 1 < ROUND
            ? { ...g, phase: 'asking', index: g.index + 1, stamp: null }
            : { ...g, phase: 'done' },
        ),
      ok ? 1300 : 1900,
    );
  }

  return { game, begin, stamp };
}

/** The status line and message beside the photo. */
function readout({ phase, desk, round, index, right, stamp }: Game) {
  const count = {
    intro: 'SPOT CHECK: 5 TRAVELLERS',
    asking: `TRAVELLER ${index + 1}/${ROUND}`,
    stamped: `TRAVELLER ${index + 1}/${ROUND}`,
    done: 'CHECK COMPLETE',
  }[phase];
  const score = { intro: '', asking: `${right} ✓`, stamped: `${right} ✓`, done: `${right}/${ROUND}` }[
    phase
  ];

  if (desk === 'failed') {
    const message =
      "The game server didn't answer. It runs on a home server, so it may be down for a bit.";
    return { count, score, message, tone: 'wrong' as const };
  }
  if (phase === 'stamped' && stamp) {
    const { name, born, nationality } = round[index];
    const truth = NATIONS[nationality].label;
    return {
      count,
      score,
      message: `${name}, born ${born}. ${truth}, ${stamp.ok ? 'right' : `not ${NATIONS[stamp.nation].label}`}.`,
      tone: stamp.ok ? ('right' as const) : ('wrong' as const),
    };
  }
  const message = {
    intro:
      'Real people with one citizenship, photographed for Wikimedia Commons. Stamp the passport you think each one holds.',
    asking: 'Who issued this passport?',
    stamped: '',
    done: VERDICTS[right],
  }[phase];
  return { count, score, message, tone: undefined };
}

function PassportStamp({ stamp }: { stamp: Game['stamp'] }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'absolute right-[8%] bottom-[8%] aspect-square w-[46%] transform-[rotate(var(--rot,0deg))] place-items-center rounded-full border-3 border-current bg-[rgba(10,10,12,0.35)] before:absolute before:inset-[5px] before:box-content before:rounded-full before:border before:border-current',
        stamp
          ? 'grid animate-[ald-thump_240ms_cubic-bezier(.2,1.6,.4,1)_both] text-[rgb(var(--ink))] motion-reduce:animate-none'
          : 'hidden',
        stamp &&
          !stamp.ok &&
          "after:absolute after:box-content after:transform-[rotate(-24deg)_translateY(1.3rem)] after:border-2 after:border-foreground after:bg-[rgba(10,10,12,0.5)] after:px-[0.3rem] after:font-mono after:text-[0.8rem] after:font-extrabold after:text-foreground warm:after:border-white warm:after:text-white after:content-['VOID']",
      )}
      style={
        stamp
          ? ({ '--rot': stamp.tilt, '--ink': NATIONS[stamp.nation].tint } as CSSProperties)
          : undefined
      }
    >
      {stamp && <b>{NATIONS[stamp.nation].label}</b>}
    </div>
  );
}

const DESK_BUTTON =
  'rounded-md border px-[0.9rem] py-[0.65rem] font-mono text-[0.8rem] font-semibold transition-[background,border-color,transform] duration-[150ms,150ms,80ms] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[rgb(var(--tint))] enabled:active:transform-[translateY(1px)] disabled:cursor-default disabled:opacity-45';

export function AllLookDifferentShowcase() {
  const { game, begin, stamp } = useSpotCheck();
  const { phase, desk } = game;
  const face = game.round[game.index];
  const playing = phase === 'asking' || phase === 'stamped';
  const { count, score, message, tone } = readout(game);

  return (
    <div
      className="mb-8 warm:[--tint:var(--tint-ink)]!"
      style={{ '--tint': TINT, '--tint-ink': toInk(TINT) } as CSSProperties}
    >
      <Card className="relative rounded-2xl border-[rgba(var(--tint),calc(0.14*var(--press)))] p-7 text-foreground max-[560px]:p-5">
        <ShowcaseHeader
          name="All Look Different?"
          className="mb-2"
          nameClassName="text-[rgb(var(--tint))]"
          badge="game"
          badgeClassName="bg-[rgba(var(--tint),0.14)] text-[rgba(var(--tint),calc(0.85*var(--press)))]"
        />
        <ShowcaseTagline className="mb-5">
          British, German or French. The face is all you get.
        </ShowcaseTagline>

        <div className="grid grid-cols-[minmax(0,220px)_1fr] items-start gap-6 max-[560px]:grid-cols-[1fr]">
          <div className="relative aspect-square overflow-hidden rounded-lg border border-hud-tooltip-border bg-code max-[560px]:mx-auto max-[560px]:w-full max-[560px]:max-w-[260px]">
            <img
              className="block size-full object-cover"
              src={face && `${GAME}/${face.image}`}
              alt={face ? `Traveller ${game.index + 1}` : ''}
            />
            <div className="absolute inset-0 grid place-items-center" hidden={!!face}>
              <span className="font-heading text-[4rem] text-fg-ghost" aria-hidden="true">
                ?
              </span>
            </div>
            <PassportStamp stamp={game.stamp} />
          </div>

          <div className="flex min-h-full flex-col gap-[0.9rem]">
            <div
              className="flex justify-between font-mono text-[0.65rem] tracking-[0.08em] text-fg-tertiary"
              aria-live="polite"
            >
              <span>{count}</span>
              <span className="text-[rgba(var(--tint),calc(0.9*var(--press)))]">{score}</span>
            </div>
            <p
              className={cn(
                'min-h-[3em] text-[0.85rem] leading-[1.5] text-fg-tertiary',
                tone && 'text-[rgb(var(--ink))] warm:text-[rgb(var(--on-white))]',
              )}
              style={tone && dye(tone === 'right' ? 'german' : 'french')}
            >
              {message}
            </p>

            <div>
              <Button
                variant="ghost"
                size="none"
                type="button"
                hidden={playing}
                disabled={desk === 'opening'}
                onClick={begin}
                className={cn(
                  DESK_BUTTON,
                  'border-[rgba(var(--tint),0.4)] bg-[rgba(var(--tint),0.12)] text-[rgb(var(--tint))] enabled:hover:bg-[rgba(var(--tint),0.2)]',
                )}
              >
                {desk === 'opening'
                  ? 'Opening the desk…'
                  : desk === 'failed'
                    ? 'Try again'
                    : phase === 'done'
                      ? 'Check five more'
                      : 'Start the check'}
              </Button>
              <div
                className="grid grid-cols-3 gap-2"
                role="group"
                aria-label="Stamp a nationality"
                hidden={!playing}
              >
                {NATION_IDS.map((nation) => (
                  <Button
                    key={nation}
                    variant="ghost"
                    size="none"
                    type="button"
                    disabled={phase === 'stamped'}
                    onClick={() => stamp(nation)}
                    style={dye(nation)}
                    className={cn(
                      DESK_BUTTON,
                      'warm:[--ink:var(--on-white)]! border-[rgba(var(--ink),0.4)] text-[rgb(var(--ink))] enabled:hover:bg-[rgba(var(--ink),0.12)]',
                    )}
                  >
                    {NATIONS[nation].label}
                  </Button>
                ))}
              </div>
            </div>

            <p className="mt-auto text-[0.68rem] leading-[1.4] text-fg-quaternary">
              {face && (
                <>
                  {`Photo: ${face.author}, `}
                  <a href={face.source} target="_blank" rel="noopener">
                    {face.license}
                  </a>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="mt-[1.4rem] flex flex-wrap justify-between gap-x-4 gap-y-2 border-t border-hud-tooltip-border pt-4">
          <ShowcaseLink
            href={GAME}
            className="text-[0.7rem] text-[rgba(var(--tint),calc(0.85*var(--press)))] hover:text-[rgba(var(--tint),0.95)]"
          >
            play all 18 at alllookdifferent.c2k.page ↗
          </ShowcaseLink>
          <span className="flex gap-4">
            {[
              ['after alllooksame.com ↗', 'http://alllooksame.com/'],
              ['github ↗', 'https://github.com/c2keesey/All-look-different'],
            ].map(([label, href]) => (
              <ShowcaseLink
                key={href}
                href={href}
                className="text-[0.7rem] text-[rgba(var(--tint),calc(0.55*var(--press)))] hover:text-[rgba(var(--tint),0.95)]"
              >
                {label}
              </ShowcaseLink>
            ))}
          </span>
        </div>
      </Card>
    </div>
  );
}
