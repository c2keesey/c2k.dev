import { useRef, useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { PauseToggle, stillness } from './demo-kit';
import {
  ShowcaseFooter,
  ShowcaseHeader,
  ShowcaseLink,
  ShowcaseShell,
  ShowcaseTagline,
  ShowcaseText,
  TechStack,
} from './kit';

/** The lamp, filmed in a dark room. It has no sound, and ends about where it starts, so it loops. */
function LampVideo() {
  const video = useRef<HTMLVideoElement>(null);
  // It flashes, so it waits to be asked where motion is unwelcome. A phone saving power may also
  // refuse to start it, so the button follows what the video is doing.
  const [autoPlay] = useState(() => !stillness());
  const [paused, setPaused] = useState(true);

  const toggle = () => {
    if (video.current!.paused) video.current!.play().catch(() => {});
    else video.current!.pause();
  };

  return (
    <div data-lit className="relative mb-3 overflow-hidden rounded-lg border bg-black [--ink:255,255,255]">
      <video
        ref={video}
        src="/lightning-cloud/lamp.mp4"
        poster="/lightning-cloud/lamp.jpg"
        aria-label="Blue lightning flashing through a cloud that hangs from a hook"
        autoPlay={autoPlay}
        muted
        loop
        playsInline
        onPlay={() => setPaused(false)}
        onPause={() => setPaused(true)}
        className="block aspect-video w-full"
      />
      <div className="absolute right-2 bottom-2 rounded-full bg-black/40">
        <PauseToggle paused={paused} onClick={toggle} />
      </div>
    </div>
  );
}

export function LightningCloudShowcase() {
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
        lets it fade.
      </ShowcaseText>

      <LampVideo />

      <TechStack items={['C++', 'Arduino', 'FastLED', 'ESP32', 'WS2812']} />

      <ShowcaseFooter>
        <Badge variant="note">Built in 2021</Badge>
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          <ShowcaseLink href="https://www.reddit.com/r/FastLED/comments/pptclq/my_first_fastled_project_lightning_cloud_with_4/">
            Post on r/FastLED ↗
          </ShowcaseLink>
          <ShowcaseLink href="https://github.com/c2keesey/LightningCloud">
            Firmware on GitHub ↗
          </ShowcaseLink>
        </div>
      </ShowcaseFooter>
    </ShowcaseShell>
  );
}
