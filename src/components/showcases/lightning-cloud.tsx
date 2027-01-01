import { Badge } from '@/components/ui/badge';
import { useCanvas } from '@/hooks/use-canvas';
import {
  ShowcaseFooter,
  ShowcaseHeader,
  ShowcaseLink,
  ShowcasePhoto,
  ShowcaseShell,
  ShowcaseTagline,
  ShowcaseText,
  TechStack,
} from './kit';
import { lightningLamp } from './lightning-lamp';

export function LightningCloudShowcase() {
  const canvas = useCanvas(lightningLamp);

  return (
    <ShowcaseShell
      tint="165, 180, 255"
      className="warm:[--tint-ink:79,94,176]!"
      cardClassName="border-[rgba(100,120,180,calc(0.12*var(--press)))]"
    >
      <ShowcaseHeader
        name="Lightning Cloud"
        nameClassName="text-[rgba(200,210,255,0.9)] warm:text-[rgb(var(--tint))]"
        badge="hardware"
      />
      <ShowcaseTagline>My first FastLED project</ShowcaseTagline>
      <ShowcaseText>
        I wanted a lamp that could do thunderstorms. Four bolts of LEDs are wound through the
        cloud. An ESP32 picks one at random, runs it out a light at a time, then flashes it and
        lets it fade. The cloud below runs the same code.
      </ShowcaseText>

      <ShowcasePhoto src="/lightning-cloud.gif" alt="Lightning flashing inside the cloud lamp" />

      {/* Lightning wants a night to strike in, whatever the page around it is doing */}
      <div data-lit className="mb-3 overflow-hidden rounded-lg border bg-overlay warm:bg-[#0f1026]">
        <canvas ref={canvas} className="block aspect-video w-full" />
      </div>

      <TechStack items={['C++', 'Arduino', 'FastLED', 'ESP32', 'WS2812']} />

      <ShowcaseFooter>
        <Badge variant="note">Built in 2021</Badge>
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          <ShowcaseLink href="https://www.reddit.com/r/FastLED/comments/pptclq/my_first_fastled_project_lightning_cloud_with_4/">
            Watch the lamp on r/FastLED ↗
          </ShowcaseLink>
          <ShowcaseLink href="https://github.com/c2keesey/LightningCloud">
            Firmware on GitHub ↗
          </ShowcaseLink>
        </div>
      </ShowcaseFooter>
    </ShowcaseShell>
  );
}
