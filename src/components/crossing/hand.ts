/**
 * Zooming by hand: a scroll or a pinch, as one number. It is the natural log of how much
 * larger everything should look than when the hand took hold, so below zero is out.
 */
interface Hand {
  /** Which way a zoom can go from here. Null while one is under way by itself. */
  way: () => 'in' | 'out' | null;
  /** What scrolls here, if anything has more than fits */
  scroller: () => HTMLElement;
  pull: (amount: number) => void;
  drop: () => void;
}

/**
 * Scrolling this far shrinks everything to about a third, px. One notch of a mouse wheel is
 * then a look, which springs back, and two are enough to go.
 */
const REACH = 320;
/** A wheel says nothing when it stops. It has stopped once it has been quiet this long, ms. */
const QUIET = 150;

export function watchHand(el: HTMLElement, { way, scroller, pull, drop }: Hand): () => void {
  const stop = new AbortController();
  const listen = (type: string, handler: (e: never) => void) =>
    el.addEventListener(type, handler as EventListener, { passive: false, signal: stop.signal });

  /** Keep to the way this zoom can go */
  const toward = (going: 'in' | 'out', amount: number) =>
    going === 'in' ? Math.max(0, amount) : Math.min(0, amount);

  const atEdge = (px: number) => {
    const { scrollTop, scrollHeight, clientHeight } = scroller();
    return px < 0 ? scrollTop <= 0 : scrollTop + clientHeight >= scrollHeight - 1;
  };

  // ── Wheel and trackpad ──
  // One turn of the wheel or one swipe is a single gesture. What it is for is settled as it
  // starts, so a flick that reaches the end of the page does not run on into a zoom.
  let wheel: { going: 'in' | 'out' | null; amount: number; sign: number } | null = null;
  let quiet: ReturnType<typeof setTimeout>;
  const turned = (e: WheelEvent) => {
    const px = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientHeight : 1);
    // A trackpad's pinch arrives as a wheel with the control key down
    const pinch = e.ctrlKey;
    if (!wheel) {
      const going = way();
      const ours = pinch ? (going === 'in') === px < 0 : going === 'out' && atEdge(px);
      wheel = { going: ours ? going : null, amount: 0, sign: Math.sign(px) };
      // Nothing scrolls under a zoom that is still going
      if (going === null) e.preventDefault();
    }
    if (!wheel.going) return;
    e.preventDefault();
    // Whichever way a scroll sets off leads out. The other way takes it back.
    const step = pinch ? -px / 100 : (-px * wheel.sign) / REACH;
    wheel.amount = toward(wheel.going, wheel.amount + step);
    pull(wheel.amount);
  };
  listen('wheel', (e: WheelEvent) => {
    clearTimeout(quiet);
    turned(e);
    // Counted from here, because the first pull has all the lines to take off the chart
    quiet = setTimeout(() => {
      if (wheel?.going) drop();
      wheel = null;
    }, QUIET);
  });

  // ── Fingers: two that pinch, or one that pulls the page down from its top ──
  const apart = ([a, b]: TouchList | Touch[]) =>
    Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  let touch: { from: number; fingers: number; going: 'in' | 'out' | null; settled: boolean } | null = null;
  listen('touchstart', (e: TouchEvent) => {
    if (touch?.going) drop();
    const going = way();
    const fingers = e.touches.length;
    touch =
      going && (fingers === 2 || (fingers === 1 && going === 'out' && atEdge(-1)))
        ? { from: fingers === 2 ? apart(e.touches) : e.touches[0].clientY, fingers, going, settled: false }
        : null;
  });
  listen('touchmove', (e: TouchEvent) => {
    if (!touch?.going || e.touches.length !== touch.fingers || !e.cancelable) return;
    const amount =
      touch.fingers === 2
        ? Math.log(apart(e.touches) / touch.from)
        : (touch.from - e.touches[0].clientY) / REACH;
    if (!touch.settled) {
      if (amount === 0) return e.preventDefault();
      // The browser keeps the pinches and scrolls that go the other way
      if (amount > 0 !== (touch.going === 'in')) return void (touch.going = null);
      touch.settled = true;
    }
    e.preventDefault();
    pull(toward(touch.going, amount));
  });
  const lift = () => {
    if (touch?.settled) drop();
    touch = null;
  };
  listen('touchend', lift);
  listen('touchcancel', lift);

  // ── Safari's trackpad pinch ──
  if (!('ontouchstart' in window)) {
    type Gesture = Event & { scale: number };
    let going: 'in' | 'out' | null = null;
    listen('gesturestart', (e: Gesture) => {
      going = way();
      e.preventDefault();
    });
    listen('gesturechange', (e: Gesture) => {
      e.preventDefault();
      if (going) pull(toward(going, Math.log(e.scale)));
    });
    listen('gestureend', (e: Gesture) => {
      e.preventDefault();
      if (going) drop();
      going = null;
    });
  }

  return () => {
    clearTimeout(quiet);
    stop.abort();
  };
}
