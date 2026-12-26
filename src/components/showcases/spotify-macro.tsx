import { useRef, useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useCanvas } from '@/hooks/use-canvas';
import {
  ShowcaseFooter,
  ShowcaseHeader,
  ShowcaseLink,
  ShowcaseShell,
  ShowcaseTagline,
  ShowcaseText,
  TechStack,
} from './kit';
import { automationScenes, type AutomationId } from './spotify-macro-viz';

const AUTOMATIONS: { id: AutomationId; icon: string; name: string; detail: string }[] = [
  { id: 'flow', icon: '↔', name: 'playlist flow', detail: 'emoji-based routing' },
  { id: 'classify', icon: '◈', name: 'classifier', detail: 'genre sorting' },
  { id: 'daily', icon: '♡', name: 'daily likes', detail: 'liked → playlist' },
  { id: 'save', icon: '⌘', name: 'save current', detail: 'hotkey → library' },
  { id: 'sync', icon: '⇅', name: 'playlist sync', detail: 'local DJ mirror' },
];

export function SpotifyMacroShowcase() {
  const [active, setActive] = useState<AutomationId>('flow');
  const current = useRef(active);
  current.current = active;
  const canvas = useCanvas((view) => automationScenes(view, () => current.current));

  return (
    <ShowcaseShell tint="30, 215, 96">
      <ShowcaseHeader name="spotify-macro" badge="automation" />
      <ShowcaseTagline>Spotify library, sorted by machine</ShowcaseTagline>
      <ShowcaseText className="mb-4">
        Python automations that keep my Spotify library sorted. The whole library is cached locally
        so classification runs offline; the current model reads track metadata and a 30-second audio
        embedding to decide which folder a new song belongs in.
      </ShowcaseText>

      <Tabs
        className="contents"
        value={active}
        onValueChange={(id) => setActive(id as AutomationId)}
      >
        <TabsList className="mb-3 flex gap-[0.4rem] overflow-x-auto pb-1 [-webkit-overflow-scrolling:touch]">
          {AUTOMATIONS.map(({ id, icon, name, detail }) => (
            <TabsTrigger
              key={id}
              value={id}
              className="flex shrink-0 items-center gap-[0.4rem] rounded-md border border-fg-ghost bg-[rgba(255,255,255,0.04)] px-[0.6rem] py-[0.4rem] transition-all hover:border-[rgba(var(--tint),0.2)] hover:bg-[rgba(var(--tint),0.08)] data-[state=active]:border-[rgba(var(--tint),0.35)] data-[state=active]:bg-[rgba(var(--tint),0.1)]"
            >
              <div className="text-[1rem] leading-none text-[rgba(var(--tint),0.7)]">{icon}</div>
              <div className="flex flex-col text-left">
                <span className="font-mono text-[0.65rem] font-semibold text-fg-secondary">
                  {name}
                </span>
                <span className="font-mono text-[0.55rem] text-fg-quaternary">{detail}</span>
              </div>
            </TabsTrigger>
          ))}
        </TabsList>

        {/* One canvas for every tab, so switching never tears it down */}
        <TabsContent
          value={active}
          tabIndex={-1}
          className="mb-3 overflow-hidden rounded-lg border bg-overlay"
        >
          <canvas ref={canvas} className="block h-[100px] w-full" />
        </TabsContent>
      </Tabs>

      <TechStack items={['Python', 'Spotipy', 'cron', 'macOS', 'LaunchAgents']} />

      <ShowcaseFooter>
        <Badge variant="note">hand-written · 2024 · pre-LLM</Badge>
        <ShowcaseLink href="https://github.com/c2keesey/spotify-macro">
          github.com/c2keesey/spotify-macro ↗
        </ShowcaseLink>
      </ShowcaseFooter>
    </ShowcaseShell>
  );
}
