import { Badge } from '@/components/ui/badge';
import { useCanvas, type CanvasView } from '@/hooks/use-canvas';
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

interface Segment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  alpha: number;
  width: number;
}

interface Bolt {
  segments: Segment[];
  born: number;
  flashCount: number;
  lastFlash: number;
  /** When the strobe ended and the fade began */
  fadeStart: number | null;
}

/** Bolts drop from a faint cloud, fork, strobe, then fade. */
function lightningAnimation(view: CanvasView) {
  const { ctx } = view;
  let bolts: Bolt[] = [];
  let lastBolt = 0;

  function createBolt(time: number, cloudY: number): Bolt {
    const { w, h } = view;
    const segments: Segment[] = [];
    let x = w * 0.2 + Math.random() * w * 0.6;
    let y = cloudY;
    const mainLen = 8 + Math.floor(Math.random() * 6);

    for (let i = 0; i < mainLen; i++) {
      const nx = x + (Math.random() - 0.5) * 20;
      const ny = y + (h - cloudY) / mainLen + Math.random() * 4;
      segments.push({ x1: x, y1: y, x2: nx, y2: ny, alpha: 1, width: 2 });
      x = nx;
      y = ny;

      if (i > 2 && Math.random() < 0.3) {
        let fx = x;
        let fy = y;
        const forkLen = 2 + Math.floor(Math.random() * 4);
        const dir = Math.random() < 0.5 ? -1 : 1;
        for (let j = 0; j < forkLen; j++) {
          const fnx = fx + dir * (5 + Math.random() * 10);
          const fny = fy + ((h - cloudY) / mainLen) * 0.7 + Math.random() * 3;
          segments.push({ x1: fx, y1: fy, x2: fnx, y2: fny, alpha: 0.7, width: 1 });
          fx = fnx;
          fy = fny;
        }
      }
    }

    return { segments, born: time, flashCount: 0, lastFlash: time, fadeStart: null };
  }

  function drawCloud(time: number, cloudY: number) {
    const { w } = view;
    // The cloud glows while a bolt is striking
    const striking = bolts.some((b) => b.fadeStart === null);
    const glow = striking ? 0.06 + Math.sin(time / 200) * 0.02 : 0.02;
    const gradient = ctx.createRadialGradient(w / 2, cloudY * 0.6, 10, w / 2, cloudY * 0.6, w * 0.5);
    gradient.addColorStop(0, `rgba(140, 160, 200, ${glow * 2})`);
    gradient.addColorStop(1, 'transparent');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, cloudY + 10);
  }

  function drawBolt(bolt: Bolt, brightness: number) {
    for (const { x1, y1, x2, y2, alpha, width } of bolt.segments) {
      for (const [color, strength, lineWidth] of [
        ['165, 180, 255', 0.3, width + 4],
        ['200, 210, 255', 1, width],
      ] as const) {
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.strokeStyle = `rgba(${color}, ${alpha * brightness * strength})`;
        ctx.lineWidth = lineWidth;
        ctx.stroke();
      }
    }
  }

  return (time: number) => {
    const { w, h } = view;
    if (w === 0) return;
    const cloudY = h * 0.2;
    ctx.clearRect(0, 0, w, h);
    drawCloud(time, cloudY);

    if (time - lastBolt > 1200 + Math.random() * 2000) {
      bolts.push(createBolt(time, cloudY));
      lastBolt = time;
    }

    bolts = bolts.filter((bolt) => {
      if (bolt.fadeStart !== null) {
        const alpha = 1 - (time - bolt.fadeStart) / 800;
        if (alpha <= 0) return false;
        drawBolt(bolt, alpha);
        return true;
      }
      if (time - bolt.lastFlash > 60) {
        bolt.flashCount++;
        bolt.lastFlash = time;
      }
      drawBolt(bolt, bolt.flashCount % 2 === 1 ? 1 : 0.5);
      if (bolt.flashCount >= 4) bolt.fadeStart = time;
      return true;
    });
  };
}

export function LightningCloudShowcase() {
  const canvas = useCanvas(lightningAnimation);

  return (
    <ShowcaseShell
      tint="165, 180, 255"
      className="warm:[--tint-ink:79,94,176]!"
      cardClassName="border-[rgba(100,120,180,calc(0.12*var(--press)))]"
    >
      <ShowcaseHeader
        name="LightningCloud"
        nameClassName="text-[rgba(200,210,255,0.9)] warm:text-[rgb(var(--tint))]"
        badge="hardware"
      />
      <ShowcaseTagline>LED lightning cloud</ShowcaseTagline>
      <ShowcaseText>
        A cloud that makes its own lightning. Four WS2812 strips, and bolts generated at runtime with
        branching forks, strobe and fade. No animation files, just an ESP32 doing math.
      </ShowcaseText>

      <ShowcasePhoto src="/lightning-cloud.gif" alt="Lightning cloud in action" />

      {/* Lightning wants a night to strike in, whatever the page around it is doing */}
      <div data-lit className="mb-3 overflow-hidden rounded-lg border bg-overlay warm:bg-[#0f1026]">
        <canvas ref={canvas} className="block h-[120px] w-full" />
      </div>

      <TechStack items={['C++', 'Arduino', 'FastLED', 'ESP32', 'WS2812']} />

      <ShowcaseFooter>
        <Badge variant="note">hand-written · 2021 · pre-LLM</Badge>
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          <ShowcaseLink href="https://www.reddit.com/r/FastLED/comments/pptclq/my_first_fastled_project_lightning_cloud_with_4/">
            see it on r/FastLED ↗
          </ShowcaseLink>
          <ShowcaseLink href="https://github.com/c2keesey/LightningCloud">
            github/LightningCloud ↗
          </ShowcaseLink>
        </div>
      </ShowcaseFooter>
    </ShowcaseShell>
  );
}
