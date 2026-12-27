import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import {
  ShowcaseFooter,
  ShowcaseHeader,
  ShowcaseLink,
  ShowcaseShell,
  ShowcaseTagline,
  ShowcaseText,
  TechStack,
} from './kit';
import { SkillsTerminal } from './skills';

export function DotfilesShowcase() {
  return (
    <ShowcaseShell tint="168, 85, 247" cardClassName="border-glass-border text-white warm:text-foreground">
      <ShowcaseHeader
        name="dotfiles"
        nameClassName="text-purple"
        badge="config"
        badgeClassName="bg-purple-bg text-purple"
      />
      <ShowcaseTagline>Developer environment as code</ShowcaseTagline>
      <ShowcaseText className="mb-4">
        Shell, editor, Claude Code setup, custom tools. All of it lives in one repo and gets
        symlinked into place, so a new machine is a git clone and one script.
      </ShowcaseText>

      <Collapsible className="contents">
        <div className="flex gap-[0.4rem] overflow-x-auto [-webkit-overflow-scrolling:touch]">
          <CollapsibleTrigger asChild>
            <Button
              variant="ghost"
              size="none"
              className="flex shrink-0 items-center gap-[0.4rem] rounded-md border border-glass-highlight-strong bg-code px-[0.6rem] py-[0.4rem] transition-all hover:border-glass-border hover:bg-purple-bg-subtle data-[state=open]:border-purple-glow data-[state=open]:bg-purple-bg-subtle"
            >
              <div className="font-mono text-[1rem] leading-none text-purple">/</div>
              <div className="flex flex-col text-left">
                <span className="font-mono text-[0.65rem] font-semibold text-fg-secondary">
                  skills
                </span>
                <span className="font-mono text-[0.55rem] text-fg-quaternary">slash commands</span>
              </div>
            </Button>
          </CollapsibleTrigger>
        </div>

        {/* The duration is important because Radix zeroes it inline to measure */}
        <CollapsibleContent
          forceMount
          className="max-h-0 overflow-hidden opacity-0 transition-[max-height,opacity] duration-[500ms,300ms]! ease-[cubic-bezier(0.16,1,0.3,1),ease] data-[state=open]:max-h-[2000px] data-[state=open]:opacity-100"
        >
          <SkillsTerminal className="mt-3" />
        </CollapsibleContent>
      </Collapsible>

      <TechStack items={['Bash', 'Zsh', 'Claude Code', 'Tmux', 'Git']} className="mt-3" />

      <ShowcaseFooter className="flex-nowrap items-stretch justify-end gap-0">
        <ShowcaseLink
          href="https://github.com/c2keesey/dotfiles"
          className="text-purple-dim hover:text-purple"
        >
          github.com/c2keesey/dotfiles ↗
        </ShowcaseLink>
      </ShowcaseFooter>
    </ShowcaseShell>
  );
}
