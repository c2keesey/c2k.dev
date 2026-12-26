import { useRef, useState } from 'react';

import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useCanvas } from '@/hooks/use-canvas';
import { scramble } from '@/lib/scramble';
import {
  ShowcaseFooter,
  ShowcaseHeader,
  ShowcaseLink,
  ShowcaseShell,
  ShowcaseTagline,
  ShowcaseText,
  TechStack,
} from './kit';
import { QUESTIONS, startAtlas, type SceneId } from './maia-atlas';

export function MaiaShowcase() {
  const [scene, setScene] = useState<SceneId>(QUESTIONS[0].id);
  const [answered, setAnswered] = useState(false);
  const typed = useRef<HTMLSpanElement>(null);
  const answer = useRef<HTMLParagraphElement>(null);
  const stopDecode = useRef<() => void>(undefined);
  const select = useRef<(id: SceneId) => void>(undefined);

  const show = (id: SceneId) => {
    stopDecode.current?.();
    setScene(id);
    setAnswered(false);
  };

  const canvas = useCanvas((view, el) => {
    const atlas = startAtlas(view, el, {
      onScene: show,
      onType: (text) => {
        typed.current!.textContent = text;
      },
      onAnswer: (id) => {
        setAnswered(true);
        const { answer: text } = QUESTIONS.find((q) => q.id === id)!;
        stopDecode.current = scramble(answer.current!, text, { duration: 700 });
      },
    });
    select.current = atlas.select;
    return {
      draw: atlas.draw,
      cleanup: () => {
        stopDecode.current?.();
        atlas.cleanup();
      },
    };
  });

  const question = QUESTIONS.find((q) => q.id === scene)!;

  return (
    <ShowcaseShell
      tint="6, 182, 212"
      cardClassName="border-[rgba(6,182,212,0.2)] bg-[rgba(3,42,47,0.65)] text-white warm:border-[rgba(8,145,178,0.2)] warm:bg-[rgba(8,145,178,0.08)] warm:text-foreground"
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
        badgeClassName="bg-[rgba(6,182,212,0.2)] text-[rgba(6,182,212,0.85)] warm:bg-[rgba(8,145,178,0.12)] warm:text-[rgba(8,145,178,0.9)]"
      />
      <ShowcaseTagline className="warm:text-foreground">AI geospatial platform</ShowcaseTagline>
      <ShowcaseText>
        The interface between a question and a map. You ask in plain English; agents go find the
        parcels and draw them. Site selection, solar analysis, location intelligence.
      </ShowcaseText>

      <Tabs
        value={scene}
        onValueChange={(id) => {
          show(id as SceneId);
          select.current?.(id as SceneId);
        }}
        className="mb-3 overflow-hidden rounded-lg border border-[rgba(6,182,212,0.15)] bg-overlay warm:border-[rgba(8,145,178,0.12)] warm:bg-[rgba(8,145,178,0.06)]"
      >
        <TabsList
          aria-label="Questions for MAIA"
          className="flex border-b border-[rgba(6,182,212,0.12)]"
        >
          {QUESTIONS.map(({ id, tab }) => (
            <TabsTrigger
              key={id}
              value={id}
              className="flex-1 border-r border-[rgba(6,182,212,0.12)] py-[0.45rem] font-mono text-[0.65rem] text-fg-tertiary transition-colors last:border-r-0 hover:text-fg-secondary data-[state=active]:bg-[rgba(163,230,53,0.12)] data-[state=active]:text-[rgb(190,242,100)] warm:data-[state=active]:bg-[rgba(101,163,13,0.14)] warm:data-[state=active]:text-[rgb(63,98,18)]"
            >
              {tab}
            </TabsTrigger>
          ))}
        </TabsList>

        {/* One canvas for every question, so the camera can fly between them */}
        <TabsContent value={scene} tabIndex={-1}>
          <div className="border-b border-[rgba(6,182,212,0.12)] px-3 py-[0.6rem] font-mono">
            {/* Invisible copies hold the height of the longest question */}
            <p className="grid text-[0.7rem] leading-[1.5] text-[rgba(6,182,212,0.85)] *:[grid-area:1/1] warm:text-[rgba(14,116,144,0.95)]">
              <span aria-hidden="true">
                {'> '}
                <span ref={typed} />
              </span>
              {QUESTIONS.map(({ id, text }) => (
                <span key={id} aria-hidden="true" className="invisible">{`> ${text}`}</span>
              ))}
            </p>
            <div
              aria-hidden="true"
              data-answered={answered}
              className="mt-[0.35rem] opacity-0 transition-opacity duration-150 data-[answered=true]:opacity-100"
            >
              <p
                ref={answer}
                className="min-h-[1.35em] text-[0.8rem] font-bold text-fg-secondary"
              />
              <p className="mt-[0.15rem] grid text-[0.65rem] leading-[1.5] text-fg-tertiary *:[grid-area:1/1]">
                <span>{question.detail}</span>
                {QUESTIONS.map(({ id, detail }) => (
                  <span key={id} className="invisible">
                    {detail}
                  </span>
                ))}
              </p>
            </div>
            <p className="sr-only">
              {question.text} {question.answer} {question.detail}
            </p>
          </div>

          <canvas ref={canvas} aria-hidden="true" className="block h-[230px] w-full touch-pan-y" />
        </TabsContent>
      </Tabs>

      <TechStack
        items={['React', 'FastAPI', 'Python', 'Postgres', 'DuckDB', 'Pydantic AI', 'GCP']}
        className="warm:*:bg-[rgba(8,145,178,0.06)]"
      />

      <ShowcaseFooter>
        <span className="font-mono text-[0.6rem] text-fg-quaternary">stored answers from MAIA</span>
        <ShowcaseLink
          href="https://maia-analytics.com"
          className="text-cyan hover:text-cyan-hover warm:text-[rgba(8,145,178,0.7)] warm:hover:text-[rgba(8,145,178,1)]"
        >
          maia-analytics.com ↗
        </ShowcaseLink>
      </ShowcaseFooter>
    </ShowcaseShell>
  );
}
