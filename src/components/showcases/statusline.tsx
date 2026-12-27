import { useEffect, useRef, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { useHoverOrTap } from '@/hooks/use-hover-or-tap';
import { cn } from '@/lib/utils';
import { RepoTag, Terminal } from './terminal';

interface Segment {
  label: string;
  desc: string;
  text: string;
  className: string;
  /** Starts a new group, after a divider */
  divided?: boolean;
}

const CONTEXT = 'context usage';

const LINES: Segment[][] = [
  [
    {
      label: 'git branch',
      desc: 'The branch I’m on',
      text: 'main',
      className: 'font-medium text-[#e4e4e7]',
    },
    {
      label: 'changes',
      desc: 'Lines added and removed since I branched off',
      text: '+12 -3',
      className: 'ml-1 text-[#c084fc]',
    },
    {
      label: 'directory',
      desc: 'Where Codex is working',
      text: '~/projects/site',
      className: 'text-[#71717a]',
      divided: true,
    },
  ],
  [
    {
      label: CONTEXT,
      desc: 'How much of the context window I’ve used',
      text: '0%',
      className: 'font-medium text-[rgb(0,255,0)] transition-colors duration-50 ease-linear',
    },
    {
      label: 'weekly usage',
      desc: 'At 0.8× I’m on track to use 80% of my weekly limit',
      text: '7d ◰◱◱◱ 30% ⇡0.8×',
      className: 'text-[0.8rem] text-[rgb(168,92,67)]',
    },
    {
      label: 'system stats',
      desc: 'CPU and memory use, updated every second',
      text: '↯12 ⛁43',
      className: 'ml-1 text-[#0a5c0a]',
      divided: true,
    },
    {
      label: 'session',
      desc: 'The name and short ID of this Agent Deck session',
      text: 'feature-work_5af',
      className: 'text-[0.8rem] text-[#e4e4e7]',
      divided: true,
    },
  ],
];

const SEGMENTS = LINES.flat();

const DETAILS: { title: string; text?: string; rows?: [key: string, value: string][] }[] = [
  {
    title: 'Am I going to hit my limit?',
    text: 'I watch the arrow. Over 1× and I’m on track to run out before the weekly reset. The color shows how much room I have left in this chat.',
  },
  {
    title: 'In Codex',
    rows: [
      ['main', 'My current branch'],
      ['+12 −3', 'Lines added and removed'],
      ['~/projects/site', 'Working directory'],
    ],
  },
  {
    title: 'In tmux',
    rows: [
      ['Context', 'How full the chat is'],
      ['7d · ⇡', '30% used, 80% projected'],
      ['↯ · ⛁', '12% CPU, 43% memory'],
      ['Session', 'Agent Deck name and ID'],
    ],
  },
];

/** Green up to 60%, then a slide into red. */
function contextColor(pct: number) {
  const t = Math.min(Math.max((pct - 60) / 40, 0), 1);
  return `rgb(${Math.round(t * 255)}, ${Math.round((1 - t) * 255)}, 0)`;
}

/** The context gauge fills and drains forever, unless `paused`. */
function useContextGauge(paused: boolean) {
  const ref = useRef<HTMLSpanElement>(null);
  const gauge = useRef({ pct: 0, step: 0.5 });

  useEffect(() => {
    if (paused) return;
    const timer = setInterval(() => {
      const g = gauge.current;
      g.pct = Math.min(Math.max(g.pct + g.step, 0), 100);
      if (g.pct === 100) g.step = -0.5;
      if (g.pct === 0) g.step = 0.5;
      const shown = Math.round(g.pct);
      ref.current!.textContent = `${shown}%`;
      ref.current!.style.color = contextColor(shown);
    }, 30);
    return () => clearInterval(timer);
  }, [paused]);

  return ref;
}

export function StatuslineShowcase() {
  const [open, setOpen] = useState(false);
  const [paused, setPaused] = useState(false);
  const context = useContextGauge(paused);
  const { active, last, bind } = useHoverOrTap();

  return (
    <Collapsible open={open} onOpenChange={setOpen} className="mt-6">
      <div className="mb-3 flex items-center justify-between">
        <span className="text-[1rem] font-semibold">Codex Statusline</span>
        <RepoTag href="https://github.com/c2keesey/codex-statusline">
          GitHub ↗
        </RepoTag>
      </div>

      {/* A tap anywhere on the terminal pauses the gauge */}
      <Terminal title="codex-statusline" onClick={() => setPaused((p) => !p)}>
        <div className="px-5 py-4 font-mono text-[0.85rem] leading-[1.8]">
          {LINES.map((line, i) => (
            <div key={i} className="flex flex-wrap items-center">
              {line.map((segment) => (
                <SegmentCell
                  key={segment.label}
                  segment={segment}
                  textRef={segment.label === CONTEXT ? context : undefined}
                  {...bind(SEGMENTS.indexOf(segment))}
                />
              ))}
            </div>
          ))}
        </div>
      </Terminal>

      <div
        className={cn(
          'min-h-6 py-2 font-mono text-[0.75rem] text-muted-foreground transition-opacity',
          active === null && 'opacity-0',
        )}
      >
        {last !== null && `${SEGMENTS[last].label}: ${SEGMENTS[last].desc}`}
      </div>

      <CollapsibleTrigger asChild>
        <Button
          variant="ghost"
          size="none"
          className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg border p-[0.6rem] font-mono text-[0.75rem] text-muted-foreground transition-[border-color,color] hover:border-purple hover:text-foreground"
        >
          <span>{open ? 'Hide details' : 'What the numbers mean'}</span>
          <span>{open ? '↑' : '↓'}</span>
        </Button>
      </CollapsibleTrigger>

      {/* The duration is important because Radix zeroes it inline to measure */}
      <CollapsibleContent
        forceMount
        className="max-h-0 overflow-hidden opacity-0 transition-[max-height,opacity] duration-[400ms,300ms]! ease-[cubic-bezier(0.16,1,0.3,1),ease] data-[state=open]:max-h-[800px] data-[state=open]:opacity-100"
      >
        {DETAILS.map(({ title, text, rows }) => (
          <div key={title} className="border-b py-4 last:border-b-0">
            <h3 className="mb-2 font-mono text-[0.8rem] font-semibold text-foreground">{title}</h3>
            {text && (
              <p className="text-[0.85rem] leading-[1.6] text-muted-foreground">{text}</p>
            )}
            {rows && (
              <div className="flex flex-col gap-2">
                {rows.map(([key, value]) => (
                  <div key={key} className="flex items-baseline gap-3 text-[0.85rem]">
                    <span className="min-w-20 font-mono text-[0.75rem] whitespace-nowrap text-purple">
                      {key}
                    </span>
                    <span className="leading-[1.5] text-muted-foreground">{value}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </CollapsibleContent>
    </Collapsible>
  );
}

function SegmentCell({
  segment,
  textRef,
  ...props
}: { segment: Segment; textRef?: React.Ref<HTMLSpanElement> } & React.ComponentProps<'span'>) {
  return (
    <>
      {segment.divided && <span className="mx-1.5 text-[#3f3f46]">│</span>}
      <span
        className="relative cursor-default rounded-xs px-0.5 py-px transition-[background] data-[active=true]:bg-purple-bg"
        {...props}
      >
        <span ref={textRef} className={segment.className}>
          {segment.text}
        </span>
      </span>
    </>
  );
}
