import { useEffect, useState, useSyncExternalStore } from 'react';
import { Check, X } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { GAME, NATION_IDS, NATIONS, ROUND, SpotCheck, type GameView } from './all-look-game';
import { INKED, inked, Passport, Pile } from './all-look-passport';
import { PauseToggle, stillness } from './demo-kit';
import { ShowcaseCaption, ShowcaseFacts, ShowcaseHeader, ShowcaseShell, ShowcaseTitle } from './kit';

/** What is happening, in a sentence. */
function lineFor({ phase, page, results, paused }: GameView) {
  if (phase === 'loading') return 'Getting the portraits from the game…';
  if (phase === 'failed') return 'I couldn’t load the portraits.';
  if (phase === 'done') {
    const right = results.filter(Boolean).length;
    return right === ROUND ? 'You got all five right.' : `You got ${right} of ${ROUND} right.`;
  }
  if (!page?.stamp) {
    if (phase === 'demo') return `Pick a nationality to play${paused ? '' : ', or wait for the answer'}.`;
    return `Portrait ${Math.min(results.length + 1, ROUND)} of ${ROUND}. Pick a nationality.`;
  }
  const { face, stamp } = page;
  const who = `${face.name}, born in ${face.born}, is ${NATIONS[face.nationality].label}.`;
  if (phase === 'demo') return who;
  return `${stamp.ok ? 'Correct.' : `You picked ${NATIONS[stamp.nation].label}.`} ${who}`;
}

export function AllLookDifferentShowcase() {
  const [game] = useState(() => new SpotCheck(stillness()));
  const view = useSyncExternalStore(game.subscribe, game.getSnapshot, game.getSnapshot);
  const { phase, page, gone, results, paused } = view;
  const inRound = phase === 'playing' || phase === 'done';

  useEffect(() => {
    void game.start();
    return game.stop;
  }, [game]);

  return (
    <ShowcaseShell tint="245, 158, 11">
      <ShowcaseHeader name="All Look Different" badge="game" />
      <ShowcaseTitle controls={<PauseToggle paused={paused} onClick={game.togglePause} />}>
        British, German or French?
      </ShowcaseTitle>
      <ShowcaseCaption aria-live={inRound || phase === 'failed' ? 'polite' : 'off'}>
        {lineFor(view)}
      </ShowcaseCaption>

      <div className="relative h-[272px] max-md:h-[222px]">
        <Pile count={inRound ? ROUND - results.length - (page?.stamp ? 0 : 1) : ROUND - 1} />
        {[gone, page].map(
          (one) => one && <Passport key={one.turn} page={one} gone={one !== page} />,
        )}
      </div>

      <div className="mt-2 flex min-h-[30px] items-center justify-between gap-3">
        {phase === 'failed' || phase === 'done' ? (
          <Button
            variant="glass"
            size="card"
            type="button"
            onClick={phase === 'done' ? game.again : game.start}
          >
            {phase === 'done' ? 'Play again' : 'Try again'}
          </Button>
        ) : (
          <div className="flex gap-2" role="group" aria-label="Choose a nationality">
            {NATION_IDS.map((nation) => (
              <Button
                key={nation}
                variant="glass"
                size="card"
                type="button"
                disabled={!page}
                aria-pressed={phase === 'playing' && page?.stamp?.nation === nation}
                onClick={() => game.guess(nation)}
                style={inked(nation)}
                className={INKED}
              >
                {NATIONS[nation].label}
              </Button>
            ))}
          </div>
        )}
        <Score results={results} shown={inRound} />
      </div>

      <ShowcaseFacts
        made="2025"
        tech={['JavaScript', 'Wikidata', 'Wikimedia Commons', 'Cloudflare Workers']}
        links={[
          { href: 'https://github.com/c2keesey/All-look-different', name: 'GitHub' },
          { href: GAME, name: 'Play all 18' },
        ]}
        note="Inspired by alllooksame.com."
      />
    </ShowcaseShell>
  );
}

/** A mark for each portrait of the round, filled in as it goes. */
function Score({ results, shown }: { results: boolean[]; shown: boolean }) {
  return (
    <div
      role="img"
      aria-label={`${results.filter(Boolean).length} right so far`}
      aria-hidden={!shown}
      className={cn(
        'flex gap-1 transition-opacity duration-300 motion-reduce:transition-none',
        !shown && 'opacity-0',
      )}
    >
      {Array.from({ length: ROUND }, (_, i) => {
        const Mark = results[i] ? Check : X;
        return (
          <span
            key={i}
            style={inked(results[i] === false ? 'french' : 'german')}
            className={cn(
              INKED,
              'grid size-4 place-items-center rounded-full border border-fg-ghost transition-[background,border-color] duration-300',
              i < results.length &&
                'border-[rgb(var(--tint))] bg-[rgba(var(--tint),0.2)] text-[rgb(var(--tint))]',
            )}
          >
            {i < results.length && (
              <Mark
                strokeWidth={3}
                className="size-2.5 transition-[scale] duration-300 ease-snap starting:scale-0 motion-reduce:transition-none"
              />
            )}
          </span>
        );
      })}
    </div>
  );
}
