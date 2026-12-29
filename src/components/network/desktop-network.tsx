import { useContext, useEffect, useRef, useState, type CSSProperties, type MouseEvent } from 'react';

import { RISE, type WebState } from '@/components/crossing/stage';
import { SHOWCASES } from '@/components/showcases';
import { PanelContext } from '@/components/site/scramble';
import { EDGES, PROJECTS } from '@/data/projects';
import { useSiteData } from '@/hooks/use-site-data';
import { blendColors, edgesByProject, inkOf, nominalSummary, parseRgb } from '@/lib/network';
import { cn } from '@/lib/utils';
import { FocusDialog } from './focus-dialog';
import { startMesh } from './mesh';
import {
  offerFor,
  OptimizerHud,
  UpgradePopup,
  type UpgradeOffer,
  type UpgradeTarget,
} from './optimizer-hud';
import { ProjectNode } from './project-node';
import { ResourceHud } from './resource-hud';
import { useOptimizer } from './use-optimizer';

// The project network: a map of nodes joined by real connections. Shown from
// 1024px up; phones and tablets get MobileNetwork.

const BY_ID = Object.fromEntries(PROJECTS.map((p) => [p.id, p]));
const PROJECT_EDGES = edgesByProject(PROJECTS, EDGES);
const COLORS = Object.fromEntries(PROJECTS.map((p) => [p.id, parseRgb(p.color)]));
const INKS = Object.fromEntries(PROJECTS.map((p) => [p.id, parseRgb(inkOf(p))]));

const LINES = EDGES.map(({ from, to, label }) => {
  const a = BY_ID[from];
  const b = BY_ID[to];
  return {
    fromId: from,
    toId: to,
    label,
    ax: a.x,
    ay: a.y,
    bx: b.x,
    by: b.y,
    color: blendColors(a.color, b.color),
    ink: blendColors(inkOf(a), inkOf(b)),
  };
});

/** A project, everything it connects to, and the connections between them. */
function neighbourhood(id: string) {
  const edges = new Set(PROJECT_EDGES[id]);
  const projects = new Set([id]);
  for (const i of edges) {
    projects.add(EDGES[i].from);
    projects.add(EDGES[i].to);
  }
  return { edges, projects };
}

/** Connection look by game level; upgraded ones ignore highlighting. */
function lineLook(level: number, highlighted: boolean, dimmed: boolean) {
  if (level === 2) return { opacity: 0.35, strokeWidth: 2.5, strokeDasharray: 'none' };
  if (level === 1) return { opacity: 0.25, strokeWidth: 2, strokeDasharray: '6 4' };
  if (highlighted) return { opacity: 0.45, strokeWidth: 2, strokeDasharray: '6 4' };
  return { opacity: dimmed ? 0.03 : 0.15, strokeWidth: 1.5, strokeDasharray: '6 4' };
}

function SyncAge() {
  const { link, lastSync } = useSiteData();
  const [text, setText] = useState('CHECKING SERVER…');

  useEffect(() => {
    if (lastSync === null || link !== 'online') {
      setText(link === 'connecting' ? 'CHECKING SERVER…' : 'STATS UNAVAILABLE');
      return;
    }
    const update = () => {
      const s = Math.floor((Date.now() - lastSync) / 1000);
      setText(s < 5 ? 'UPDATED NOW' : s < 60 ? `UPDATED ${s}s AGO` : `UPDATED ${Math.floor(s / 60)}m AGO`);
    };
    update();
    const timer = setInterval(update, 5000);
    return () => clearInterval(timer);
  }, [link, lastSync]);

  return (
    <span className="font-mono text-[0.625rem] tracking-[0.08em] text-fg-tertiary">{text}</span>
  );
}

export function DesktopNetwork({ phase, arrivals, settle }: WebState) {
  const { active: onScreen } = useContext(PanelContext);
  const map = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const popupEl = useRef<HTMLDivElement>(null);

  /** Project whose connections are lit */
  const [lit, setLit] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  /** Project whose showcase is open */
  const [focused, setFocused] = useState<string | null>(null);

  const { game, active, tp, rate } = useOptimizer();
  const [offer, setOffer] = useState<UpgradeOffer | null>(null);
  const [popupOpen, setPopupOpen] = useState(false);
  const [popupAt, setPopupAt] = useState<{ x: number; y: number } | null>(null);

  const gameRef = useRef(game);
  gameRef.current = game;

  useEffect(() => {
    if (!onScreen) return;
    return startMesh({
      canvas: canvas.current!,
      container: map.current!,
      edges: LINES,
      colors: COLORS,
      inks: INKS,
      optimizer: () => gameRef.current,
      landing: settle,
    });
  }, [onScreen, settle]);

  const collapse = () => {
    setExpanded(null);
    setLit(null);
  };

  // Nothing stays open behind the water
  useEffect(() => {
    if (phase !== 'out') return;
    setFocused(null);
    setPopupOpen(false);
    collapse();
  }, [phase]);

  // Nothing follows the cursor while a node is open. Focus coming back from the
  // showcase is not a visit either.
  const settled = expanded !== null || focused !== null;
  const returningFocus = useRef(false);
  const highlight = (id: string) => {
    if (!settled && !returningFocus.current) setLit(id);
  };
  const unhighlight = () => {
    if (!settled) setLit(null);
  };

  // At rest → open in place → full showcase
  const select = (id: string) => {
    if (focused) return;
    if (expanded !== id) {
      setExpanded(id);
      setLit(id);
    } else if (id in SHOWCASES) {
      setFocused(id);
    } else {
      collapse();
    }
  };

  const lastFocused = useRef<string | null>(null);
  if (focused) lastFocused.current = focused;
  const returnFocus = () => {
    returningFocus.current = true;
    map.current
      ?.querySelector<HTMLElement>(`[data-project="${lastFocused.current}"]`)
      ?.focus({ preventScroll: true });
    returningFocus.current = false;
  };

  const openUpgrade = (target: UpgradeTarget, e: MouseEvent) => {
    e.preventDefault();
    if (!game) return;
    if (!game.state.activated) game.activate();
    const origin = map.current!.getBoundingClientRect();
    setPopupAt({ x: e.clientX - origin.left, y: e.clientY - origin.top });
    setOffer(offerFor(game, target));
    setPopupOpen(true);
  };

  const upgrade = () => {
    if (!game || !offer) return;
    const { target } = offer;
    const done =
      target.type === 'node' ? game.upgradeNode(target.id) : game.upgradeEdge(target.index);
    if (done) setOffer(offerFor(game, target));
  };

  useEffect(() => {
    if (!popupOpen) return;
    const onClick = (e: globalThis.MouseEvent) => {
      if (!popupEl.current!.contains(e.target as Node)) setPopupOpen(false);
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, [popupOpen]);

  useEffect(() => {
    // The dialog handles its own Escape
    if (focused || (!expanded && !popupOpen)) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setPopupOpen(false);
      if (expanded) collapse();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [focused, expanded, popupOpen]);

  const near = lit ? neighbourhood(lit) : null;
  const satellites = PROJECTS.filter((p) => p.kind === 'satellite').length;

  return (
    <>
      <div
        ref={map}
        data-slot="desktop-network"
        className="relative hidden h-full w-full overflow-hidden lg:block"
        onClick={(e) => {
          if (expanded && !(e.target as HTMLElement).closest('[data-slot=project-node]')) collapse();
        }}
      >
        {/* Vignette and dot grid */}
        <div className={cn('pointer-events-none absolute inset-0 z-10 bg-[radial-gradient(ellipse_80%_70%_at_48%_45%,transparent_0%,var(--dash-vignette-mid)_60%,var(--dash-vignette-edge)_100%)]', RISE)} />
        <div className={cn('pointer-events-none absolute inset-0 bg-[radial-gradient(circle,var(--dash-dot-grid)_1px,transparent_1px)] bg-size-[40px_40px]', RISE)} />

        <div data-header className={cn('absolute top-4 left-8 z-12 flex items-center gap-3', RISE)}>
          <span className="font-mono text-[0.85rem] font-medium tracking-[0.14em] text-fg-tertiary [text-shadow:0_0_12px_var(--purple-glow)] warm:[text-shadow:none]">
            MY PROJECTS
          </span>
          <span className="rounded-xs border border-green-border px-[0.45rem] py-[0.1rem] font-mono text-[0.625rem] tracking-[0.08em] text-status-online">
            {nominalSummary(PROJECTS)}
          </span>
          <SyncAge />
          <span
            className={cn(
              'font-mono text-[0.625rem] tracking-[0.08em] text-optimizer transition-opacity duration-300 ease-out',
              active ? 'opacity-100' : 'opacity-0',
            )}
          >
            {active && `${game!.getTotalRate().toFixed(1)} TP/s`}
          </span>
        </div>

        <div
          aria-label="Project symbols"
          className={cn('pointer-events-none absolute bottom-4 left-8 z-5 flex gap-[1.4rem] font-mono text-[0.625rem] tracking-[0.08em] text-fg-tertiary *:flex *:items-center *:gap-2 [&_b]:font-normal [&_b]:text-fg-tertiary', RISE)}
        >
          <span>
            <i className="h-2 w-[11px] rounded-[2px] border border-fg-faint" />
            PROJECTS <b>{PROJECTS.length - satellites}</b>
          </span>
          <span>
            <i className="size-1.5 transform-[rotate(45deg)] border border-fg-faint" />
            SMALL PROJECTS <b>{satellites}</b>
          </span>
        </div>

        <ResourceHud className={RISE} />

        <svg
          data-slot="web-lines"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 z-2 h-full w-full"
        >
          {LINES.map((line, i) => {
            const { opacity, ...look } = lineLook(
              game?.state.edges[i]?.level ?? 0,
              !!near?.edges.has(i),
              !!near && !near.edges.has(i),
            );
            return (
              <line
                key={i}
                x1={line.ax}
                y1={line.ay}
                x2={line.bx}
                y2={line.by}
                style={
                  {
                    '--line': line.color,
                    '--line-ink': line.ink,
                    opacity: `calc(${opacity} * var(--press))`,
                  } as CSSProperties
                }
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
                {...look}
                className="animate-[edge-flow_4s_linear_infinite] stroke-(--line) transition-opacity ease-out warm:stroke-(--line-ink)"
              />
            );
          })}
        </svg>

        {/* Labels are HTML, so the stretched SVG does not distort them */}
        {LINES.map((line, i) => (
          <div
            key={i}
            data-edge-index={i}
            style={{ left: `${(line.ax + line.bx) / 2}%`, top: `${(line.ay + line.by) / 2}%` }}
            onContextMenu={(e) => openUpgrade({ type: 'edge', index: i }, e)}
            className={cn(
              'pointer-events-auto absolute z-4 rounded-xs border border-hud-tooltip-border bg-hud-tooltip px-[0.4rem] py-[0.15rem] font-mono text-[0.625rem] whitespace-nowrap text-fg-tertiary [transition:opacity_0.2s_ease-out,transform_0.2s_cubic-bezier(.2,.8,.2,1)]',
              near?.edges.has(i)
                ? 'transform-[translate(-50%,-50%)_scale(1)] opacity-100'
                : 'transform-[translate(-50%,-50%)_scale(0.9)] opacity-0',
            )}
          >
            {line.label}
          </div>
        ))}

        <canvas ref={canvas} className={cn('pointer-events-none absolute inset-0 z-0', RISE)} />

        {PROJECTS.map((project, i) => (
          <ProjectNode
            key={project.id}
            project={project}
            arrival={arrivals[project.id] ?? 0}
            expanded={expanded === project.id}
            dimmed={!!near && !near.projects.has(project.id)}
            behind={expanded !== null && expanded !== project.id}
            game={
              game && active
                ? { level: game.state.nodes[project.id].level, rate: game.getNodeRate(project.id) }
                : null
            }
            onHighlight={highlight}
            onUnhighlight={unhighlight}
            onSelect={select}
            onUpgrade={(id, e) => openUpgrade({ type: 'node', id }, e)}
          />
        ))}

        <OptimizerHud active={active} tp={tp} rate={rate} />
        <UpgradePopup
          ref={popupEl}
          offer={offer}
          open={popupOpen}
          position={popupAt}
          onUpgrade={upgrade}
        />
      </div>

      <FocusDialog
        project={focused ? BY_ID[focused] : null}
        onClose={() => {
          setFocused(null);
          collapse();
        }}
        onClosed={returnFocus}
      />
    </>
  );
}
