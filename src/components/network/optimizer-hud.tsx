import type { Ref } from 'react';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { PROJECTS } from '@/data/projects';
import type { NetworkOptimizer } from '@/game/optimizer';
import { cn } from '@/lib/utils';

/** Running total, bottom right. Hidden until the game wakes. */
export function OptimizerHud({
  active,
  tp,
  rate,
}: {
  active: boolean;
  tp: Ref<HTMLSpanElement>;
  rate: Ref<HTMLSpanElement>;
}) {
  return (
    <Card
      data-slot="optimizer-hud"
      className={cn(
        'absolute right-8 bottom-6 z-12 rounded-lg border-[rgba(168,85,247,calc(0.1*var(--press)))] bg-node px-[0.85rem] py-[0.6rem] font-mono shadow-none backdrop-blur-[12px] transition-[opacity,transform] duration-300 ease-out',
        active
          ? 'pointer-events-auto transform-[translateY(0)] opacity-100'
          : 'pointer-events-none transform-[translateY(8px)] opacity-0',
      )}
    >
      <div className="mb-[0.3rem] text-[0.625rem] tracking-[0.15em] text-optimizer">
        NETWORK OPTIMIZER
      </div>
      <div className="flex items-baseline gap-1">
        <span ref={tp} className="text-[1.1rem] font-semibold text-[rgba(168,85,247,0.7)] warm:text-purple">
          0.0
        </span>
        <span className="text-[0.625rem] tracking-[0.1em] text-optimizer">throughput (TP)</span>
      </div>
      <div className="mt-[0.1rem] text-[0.625rem] text-optimizer">
        <span ref={rate}>0.0</span>{' '}
        <span>/s</span>
      </div>
    </Card>
  );
}

export type UpgradeTarget = { type: 'node'; id: string } | { type: 'edge'; index: number };

/** What the popup says, read once when it opens and again after each upgrade. */
export interface UpgradeOffer {
  target: UpgradeTarget;
  title: string;
  info: string;
  /** null at the top level */
  cost: number | null;
  affordable: boolean;
}

export function offerFor(game: NetworkOptimizer, target: UpgradeTarget): UpgradeOffer {
  const isNode = target.type === 'node';
  const cost = isNode ? game.getNodeUpgradeCost(target.id) : game.getEdgeUpgradeCost(target.index);
  const level =
    (isNode ? game.state.nodes[target.id] : game.state.edges[target.index])?.level ?? 0;
  const output = isNode
    ? `${game.getNodeRate(target.id).toFixed(2)} TP/s`
    : `${game.getEdgeFlowMultiplier(target.index)}x flow`;
  return {
    target,
    title: isNode ? (PROJECTS.find((p) => p.id === target.id)?.name ?? target.id) : 'Connection',
    info: `${cost === null ? 'Max level' : `Level ${level} → ${level + 1}`} · ${output}`,
    cost,
    affordable: cost !== null && game.state.tp >= cost,
  };
}

/** Upgrade menu above the right-clicked point. Stays rendered so it can fade out. */
export function UpgradePopup({
  offer,
  open,
  position,
  onUpgrade,
  ref,
}: {
  offer: UpgradeOffer | null;
  open: boolean;
  position: { x: number; y: number } | null;
  onUpgrade: () => void;
  ref: Ref<HTMLDivElement>;
}) {
  return (
    <Card
      ref={ref}
      data-slot="upgrade-popup"
      data-open={open}
      style={position ? { left: position.x, top: position.y } : undefined}
      className={cn(
        'absolute z-50 min-w-40 rounded-lg border-[rgba(168,85,247,calc(0.2*var(--press)))] bg-node-expanded px-[0.85rem] py-[0.6rem] font-mono shadow-none backdrop-blur-[16px] [transition:opacity_0.15s_ease-out,transform_0.15s_cubic-bezier(.2,.8,.2,1)]',
        open
          ? 'pointer-events-auto transform-[translate(-50%,-100%)_translateY(-12px)_scale(1)] opacity-100'
          : 'pointer-events-none transform-[translate(-50%,-100%)_translateY(-12px)_scale(0.95)] opacity-0',
      )}
    >
      <div className="mb-1 text-[0.65rem] font-semibold text-[rgba(168,85,247,0.7)] warm:text-purple">
        {offer?.title}
      </div>
      <div className="mb-[0.4rem] text-[0.625rem] text-fg-tertiary">{offer?.info}</div>
      <Button
        variant="ghost"
        size="none"
        onClick={onUpgrade}
        disabled={offer ? !offer.affordable : false}
        style={offer?.cost === null ? { display: 'none' } : undefined}
        className={cn(
          'block w-full rounded-sm border px-2 py-[0.3rem] font-mono text-[0.625rem] tracking-[0.1em] transition-all duration-150 ease-out',
          offer?.affordable
            ? 'cursor-pointer border-purple-glow bg-glass-border text-[rgba(168,85,247,0.7)] warm:text-purple hover:border-[rgba(168,85,247,0.4)] hover:bg-[rgba(168,85,247,0.2)]'
            : 'cursor-not-allowed border-purple-bg bg-purple-bg-subtle text-[rgba(168,85,247,0.4)] warm:text-purple-dim',
        )}
      >
        {offer?.affordable ? 'UPGRADE' : 'NEED MORE TP'}
      </Button>
      <div className="mt-[0.2rem] text-center text-[0.625rem] text-fg-tertiary">
        {offer && offer.cost !== null ? `${offer.cost} TP` : ''}
      </div>
    </Card>
  );
}
