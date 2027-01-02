import { useRef, useState } from 'react';

import { PauseToggle, stillness } from './demo-kit';
import {
  ShowcaseCaption,
  ShowcaseFacts,
  ShowcaseHeader,
  ShowcaseScreen,
  ShowcaseShell,
  ShowcaseTitle,
} from './kit';

/** What the video shows, from so many seconds in. Each change is timed to one of its flashes. */
const LINES = [
  { from: 0, text: 'I wanted a lamp that could do thunderstorms.' },
  { from: 2.6, text: 'Four bolts of LEDs are wound through the cloud, and an ESP32 picks one at random.' },
  { from: 7.4, text: 'It runs the bolt out a light at a time.' },
  { from: 9.6, text: 'Then it flashes the whole bolt and lets it fade.' },
];

export function LightningCloudShowcase() {
  const video = useRef<HTMLVideoElement>(null);
  // It flashes, so it waits to be asked where motion is unwelcome. A phone saving power may also
  // refuse to start it, so the button follows what the video is doing.
  const [autoPlay] = useState(() => !stillness());
  const [paused, setPaused] = useState(true);
  const [line, setLine] = useState(LINES[0].text);

  const toggle = () => {
    if (video.current!.paused) video.current!.play().catch(() => {});
    else video.current!.pause();
  };

  return (
    <ShowcaseShell tint="165, 180, 255" className="warm:[--tint-ink:79,94,176]!">
      <ShowcaseHeader name="Lightning Cloud" badge="hardware" />
      <ShowcaseTitle controls={<PauseToggle paused={paused} onClick={toggle} />}>
        My first FastLED project
      </ShowcaseTitle>
      <ShowcaseCaption>{line}</ShowcaseCaption>

      {/* Filmed in a dark room. It has no sound, and ends about where it starts, so it loops. */}
      <ShowcaseScreen>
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
          onTimeUpdate={(e) => {
            const now = e.currentTarget.currentTime;
            setLine(LINES.findLast(({ from }) => now >= from)!.text);
          }}
          className="block aspect-video w-full"
        />
      </ShowcaseScreen>

      <ShowcaseFacts
        made="2021"
        tech={['C++', 'Arduino', 'FastLED', 'ESP32', 'WS2812']}
        links={[
          { href: 'https://github.com/c2keesey/LightningCloud', name: 'GitHub' },
          {
            href: 'https://www.reddit.com/r/FastLED/comments/pptclq/my_first_fastled_project_lightning_cloud_with_4/',
            name: 'Post on r/FastLED',
          },
        ]}
      />
    </ShowcaseShell>
  );
}
