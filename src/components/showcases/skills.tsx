import { useEffect, useRef, useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { useHoverOrTap } from '@/hooks/use-hover-or-tap';
import { cn } from '@/lib/utils';
import { Terminal } from './terminal';

const COMMAND = 'show me your skills';

const SKILLS = [
  {
    cmd: '/issue-to-pr',
    desc: 'issue → code → PR → merged',
    category: 'workflow',
    detail:
      '9-step automation: branch, implement, test, review, merge. Docker worktree isolation with unique ports per branch.',
  },
  {
    cmd: '/sync',
    desc: 'pull repos, fix symlinks, rebuild config',
    category: 'devops',
    detail:
      'Syncs all ~/repos/ directories, verifies symlinks, rebuilds CLAUDE.md, runs health checks across machines.',
  },
  {
    cmd: '/pane',
    desc: 'rich tmux pane — files, diffs, logs',
    category: 'terminal',
    detail:
      'Manages a right tmux pane for displaying syntax-highlighted files, git diffs, logs, and structured data using Helix as viewer.',
  },
  {
    cmd: '/dispatch',
    desc: 'send tasks to parallel worker sessions',
    category: 'workflow',
    detail:
      'Dispatches tasks to 5 agent-deck workers, each with independent git worktree and Docker container for parallel development.',
  },
  {
    cmd: '/make-tests',
    desc: 'FastAPI test patterns + fixture guide',
    category: 'testing',
    detail:
      'Comprehensive testing guide: fixture selection, session isolation (savepoint vs committed), parallel safety, TestClient patterns.',
  },
  {
    cmd: '/mods-command',
    desc: 'pipe docs into LLM CLI with custom roles',
    category: 'tools',
    detail:
      'Creates shell functions that pipe reference docs into the mods CLI. 3-part pattern: docs file + mods.yml role + shell function.',
  },
  {
    cmd: '/resolve-pr-threads',
    desc: 'resolve GitHub review threads via GraphQL',
    category: 'git',
    detail:
      'Resolves PR review comment threads using GraphQL API. Works around GitHub REST vs GraphQL quirks for thread ID mapping.',
  },
  {
    cmd: '/bug-root-cause',
    desc: 'investigate via Linear, Logfire, Slack traces',
    category: 'debugging',
    detail:
      'Investigates bugs across Linear issues, Logfire traces, Slack threads, and code. Adds structured findings with confidence levels.',
  },
  {
    cmd: '/raycast-chrome-tab',
    desc: 'AppleScript tab switcher for Raycast',
    category: 'tools',
    detail:
      'Creates Raycast script commands that switch to existing Chrome tabs matching a URL pattern, or open the URL if not found.',
  },
];

const GLYPHS = '0123456789abcdefABCDEF~!@#$%^&*';

/** Dots turn to glyphs, then letters, left to right. */
function decode(el: HTMLElement, text: string, duration: number, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    const start = performance.now();
    const step = () => {
      if (signal.aborted) return;
      const progress = Math.min((performance.now() - start) / duration, 1);
      el.textContent = Array.from({ length: text.length }, (_, i) => {
        const char = (progress - (i / text.length) * 0.4) / 0.6;
        if (char >= 1) return text[i];
        return char > 0 ? GLYPHS[Math.floor(Math.random() * GLYPHS.length)] : '.';
      }).join('');
      if (progress < 1) requestAnimationFrame(step);
      else {
        el.textContent = text;
        resolve();
      }
    };
    requestAnimationFrame(step);
  });
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * The first time the terminal scrolls into view, type the command, then decode
 * the skills in one row at a time. `shown` rows are visible, `done` rows settled.
 */
function useSkillReveal() {
  const root = useRef<HTMLDivElement>(null);
  const [typed, setTyped] = useState('');
  const [{ shown, done }, setProgress] = useState({ shown: 0, done: 0 });

  useEffect(() => {
    const abort = new AbortController();
    const { signal } = abort;

    async function play() {
      for (let i = 0; i <= COMMAND.length; i++) {
        setTyped(COMMAND.slice(0, i));
        await wait(30 + Math.random() * 50);
        if (signal.aborted) return;
      }
      await wait(400);
      if (signal.aborted) return;

      const rows = root.current!.querySelectorAll<HTMLElement>('[data-skill]');
      for (let i = 0; i < SKILLS.length; i++) {
        const { cmd, desc, category } = SKILLS[i];
        const cells = Array.from(rows[i].children) as HTMLElement[];
        cells.forEach((cell) => (cell.textContent = ''));
        setProgress({ shown: i + 1, done: i });
        await Promise.all([
          decode(cells[0], cmd, 350, signal),
          decode(cells[1], desc, 450, signal),
          decode(cells[2], category, 250, signal),
        ]);
        setProgress({ shown: i + 1, done: i + 1 });
        await wait(80);
        if (signal.aborted) return;
      }
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        observer.disconnect();
        play();
      },
      { threshold: 0.3 },
    );
    observer.observe(root.current!);

    return () => {
      observer.disconnect();
      abort.abort();
    };
  }, []);

  return { root, typed, shown, done };
}

/** Claude Code skills, found and listed like a live session. */
export function SkillsTerminal({ className }: { className?: string }) {
  const { root, typed, shown, done } = useSkillReveal();
  const { active, last, bind } = useHoverOrTap();

  return (
    <div ref={root} className={className}>
      <Terminal title="claude code">
        <div className="flex items-center gap-2 border-b px-5 py-3 font-mono text-[0.85rem] max-[600px]:p-3">
          <span className="font-bold text-purple">❯</span>
          <span className="text-foreground">{typed}</span>
          <span
            className={cn(
              'animate-[blink_1s_step-end_infinite] text-purple',
              shown > 0 && 'hidden',
            )}
          >
            ▊
          </span>
        </div>

        <div className="py-2">
          {SKILLS.map(({ cmd, desc, category }, i) => (
            <div
              key={cmd}
              data-skill={i}
              data-shown={i < shown}
              data-done={i < done}
              className="group/skill flex translate-y-1 cursor-default items-center gap-3 px-5 py-[0.45rem] font-mono text-[0.8rem] opacity-0 transition-[opacity,translate,background] duration-150 *:invisible data-[active=true]:bg-purple-bg-subtle data-[shown=true]:translate-y-0 data-[shown=true]:opacity-100 data-[shown=true]:*:visible max-[600px]:px-3 max-[600px]:py-[0.4rem]"
              {...bind(i)}
            >
              <span className="min-w-[155px] shrink-0 font-medium text-purple after:ml-0.5 after:text-purple after:content-none after:opacity-0 after:transition-opacity after:duration-150 group-data-[active=true]/skill:after:animate-[blink_1s_step-end_infinite] group-data-[active=true]/skill:after:opacity-100 group-data-[done=true]/skill:after:content-['▊'] max-[600px]:min-w-[120px] max-[600px]:text-[0.72rem] [@media(hover:hover)]:group-hover/skill:after:animate-[blink_1s_step-end_infinite] [@media(hover:hover)]:group-hover/skill:after:opacity-100">
                {cmd}
              </span>
              <span className="flex-1 truncate text-muted-foreground max-[600px]:text-[0.7rem]">
                {desc}
              </span>
              <Badge
                variant="tech"
                className="shrink-0 tracking-[0.03em] uppercase max-[600px]:hidden"
              >
                {category}
              </Badge>
            </div>
          ))}
        </div>

        <div
          data-open={active !== null}
          className="max-h-0 overflow-hidden border-t border-transparent px-5 font-mono text-[0.72rem] leading-[1.5] text-muted-foreground opacity-0 transition-[max-height,opacity,padding] duration-[250ms,200ms,250ms] data-[open=true]:max-h-20 data-[open=true]:border-border data-[open=true]:py-[0.6rem] data-[open=true]:opacity-100 max-[600px]:data-[open=true]:px-3 max-[600px]:data-[open=true]:py-2"
        >
          <span>{last !== null && SKILLS[last].detail}</span>
        </div>
      </Terminal>
    </div>
  );
}
