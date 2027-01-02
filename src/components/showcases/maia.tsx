import { useRef, useState, type ReactNode } from 'react';

import { useCanvas } from '@/hooks/use-canvas';
import { scramble } from '@/lib/scramble';
import { cn } from '@/lib/utils';
import { PauseToggle, stillness } from './demo-kit';
import {
  GlassTabs,
  ShowcaseCaption,
  ShowcaseFacts,
  ShowcaseHeader,
  ShowcaseShell,
  ShowcaseTitle,
} from './kit';
import { QUESTIONS, startAtlas, type SceneId } from './maia-atlas';

const TABS = QUESTIONS.map(({ id, tab, text }) => ({ id, name: tab, title: text }));

/** What is said about one question. */
function Lines({ question, answer, detail }: Record<'question' | 'answer' | 'detail', ReactNode>) {
  return (
    <span className="block">
      <span className="block">{question}</span>
      {answer}
      {detail}
    </span>
  );
}

const ANSWER = 'mt-1 block font-mono font-bold text-fg-secondary';
const DETAIL = 'mt-0.5 block text-data';

export function MaiaShowcase() {
  const [scene, setScene] = useState<SceneId>(QUESTIONS[0].id);
  const [paused, setPaused] = useState(stillness);
  /** The last answer given, which stays in place while it fades out */
  const [told, setTold] = useState(QUESTIONS[0]);
  const [answered, setAnswered] = useState(false);
  const typed = useRef<HTMLSpanElement>(null);
  const answer = useRef<HTMLSpanElement>(null);
  const stopDecode = useRef<() => void>(undefined);
  const atlas = useRef<ReturnType<typeof startAtlas>>(undefined);

  const show = (id: SceneId) => {
    setScene(id);
    setAnswered(false);
  };

  const hold = (on: boolean) => {
    setPaused(on);
    atlas.current?.setPaused(on);
  };

  const canvas = useCanvas((view, el) => {
    const { draw, cleanup } = (atlas.current = startAtlas(view, el, {
      onScene: show,
      onType: (text) => {
        typed.current!.textContent = text;
      },
      onAnswer: (id) => {
        const question = QUESTIONS.find((q) => q.id === id)!;
        setTold(question);
        setAnswered(true);
        stopDecode.current?.();
        if (stillness()) answer.current!.textContent = question.answer;
        else stopDecode.current = scramble(answer.current!, question.answer, { duration: 700 });
      },
    }));
    return {
      draw,
      cleanup: () => {
        stopDecode.current?.();
        cleanup();
      },
    };
  });

  const question = QUESTIONS.find((q) => q.id === scene)!;

  return (
    <ShowcaseShell
      tint="6, 182, 212"
      cardClassName="border-[rgba(6,182,212,0.2)] bg-[rgba(3,42,47,0.65)] warm:border-[rgba(14,116,144,0.5)] warm:bg-[#edf9f9]"
    >
      <ShowcaseHeader
        name={
          <img
            src="/MAIA-logo-white.svg"
            alt="MAIA"
            className="h-[22px] w-auto warm:brightness-20"
          />
        }
        badge="Founder"
      />
      <ShowcaseTitle controls={<PauseToggle paused={paused} onClick={() => hold(!paused)} />}>
        Ask MAIA about a place
      </ShowcaseTitle>

      {/* Every question is laid out here unseen, which keeps room for the longest, so the map
          under it stays put */}
      <ShowcaseCaption aria-hidden="true" className="grid *:[grid-area:1/1]">
        <Lines
          question={
            <span className="grid *:[grid-area:1/1]">
              <span>
                <span ref={typed} />
                <span
                  className={cn(
                    'ml-px inline-block h-[1em] w-[2px] translate-y-[0.15em] bg-[rgb(var(--tint))] transition-opacity duration-300',
                    answered && 'opacity-0',
                  )}
                />
              </span>
              <span className="invisible">{question.text}</span>
            </span>
          }
          answer={
            <span
              ref={answer}
              className={cn(ANSWER, 'transition-opacity duration-150', !answered && 'opacity-0')}
            />
          }
          detail={
            <span
              className={cn(DETAIL, 'transition-opacity duration-500', !answered && 'opacity-0 duration-150')}
            >
              {told.detail}
            </span>
          }
        />
        {QUESTIONS.map((q) => (
          <span key={q.id} className="invisible">
            <Lines
              question={q.text}
              answer={<span className={ANSWER}>{q.answer}</span>}
              detail={<span className={DETAIL}>{q.detail}</span>}
            />
          </span>
        ))}
      </ShowcaseCaption>
      <p className="sr-only">
        {question.text} {question.answer} {question.detail}
      </p>

      <div className="@container">
        <GlassTabs
          label="Questions for MAIA"
          options={TABS}
          value={scene}
          onPick={(id) => {
            show(id);
            // Where motion is unwelcome the answer is just there, and it stays paused
            if (!stillness()) hold(false);
            atlas.current?.select(id);
          }}
          className="@max-[260px]:[&>button]:px-1.5"
        />
      </div>

      {/* One canvas for every question, so the camera can fly between them. It runs to the edges
          of the card, which has less padding in the stack on a phone. */}
      <div className="-mx-7 -mb-2 in-data-[slot=card-showcase]:-mx-[0.85rem]">
        <canvas
          ref={canvas}
          aria-hidden="true"
          className="block h-[330px] w-full touch-pan-y max-md:h-[280px]"
        />
      </div>

      <ShowcaseFacts
        tech={['React', 'FastAPI', 'Python', 'Postgres', 'DuckDB', 'Pydantic AI', 'GCP']}
        links={[{ href: 'https://maia-analytics.com', name: 'Visit MAIA' }]}
        note="These are saved examples."
      />
    </ShowcaseShell>
  );
}
