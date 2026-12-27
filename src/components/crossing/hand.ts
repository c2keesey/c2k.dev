type Way = 'in' | 'out';

/**
 * Zooming by hand: a scroll or a pinch, as one number. It is the natural log of how much
 * larger everything should look than when the hand took hold, so below zero is out.
 */
interface Hand {
  /** Which way a zoom can go from here. Null while one is under way by itself. */
  way: () => Way | null;
  /** On the way out by itself. Whatever is left of the scroll that sent it should do nothing. */
  leaving: () => boolean;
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
/** The first moves of a swipe are too small to say which way it is going, px */
const UNSURE = 4;

/** Open on the map, a project is there to be read, and a scroll over it is not for zooming */
const READING = '[data-view=expanded]';

/** Once the browser's own zoom is in use, scrolls and pinches are for that */
const magnified = () => (window.visualViewport?.scale ?? 1) > 1.01;

export function watchHand(el: HTMLElement, { way, leaving, pull, drop }: Hand): () => void {
  const stop = new AbortController();
  const listen = (type: string, handler: (e: never) => void) =>
    el.addEventListener(type, handler as EventListener, { passive: false, signal: stop.signal });

  /** Keep to the way this zoom can go */
  const toward = (going: Way, amount: number) =>
    going === 'in' ? Math.max(0, amount) : Math.min(0, amount);

  /** Whether a scroll has something to do here already */
  const taken = (target: EventTarget | null, px: number) => {
    for (let at = target as Element | null; at && at !== el; at = at.parentElement) {
      if (at.matches(READING)) return true;
      const { scrollTop, scrollHeight, clientHeight } = at;
      const more = px < 0 ? scrollTop > 0 : scrollTop + clientHeight < scrollHeight - 1;
      if (more && /auto|scroll/.test(getComputedStyle(at).overflowY)) return true;
    }
    return false;
  };

  // ── Wheel and trackpad ──
  // One turn of the wheel or one swipe is a single gesture. What it is for is settled as it
  // starts, so a flick that reaches the end of the page does not run on into a zoom.
  let wheel: { going: Way | null; spent: boolean; amount: number; sign: number } | null = null;
  let moved = { x: 0, y: 0 };
  let quiet: ReturnType<typeof setTimeout>;
  const turned = (e: WheelEvent) => {
    const px = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientHeight : 1);
    // A trackpad's pinch arrives as a wheel with the control key down
    const pinch = e.ctrlKey;
    if (!wheel) {
      moved = { x: moved.x + Math.abs(e.deltaX), y: moved.y + Math.abs(px) };
      if (!pinch && moved.x + moved.y < UNSURE) return;
      const going = magnified() ? null : way();
      const ours = pinch
        ? (going === 'in') === px < 0
        : going === 'out' && moved.y > moved.x && !taken(e.target, px);
      wheel = { going: ours ? going : null, spent: leaving(), amount: 0, sign: Math.sign(px) };
    }
    if (wheel.going || wheel.spent) e.preventDefault();
    if (!wheel.going) return;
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
      moved = { x: 0, y: 0 };
    }, QUIET);
  });

  // ── Fingers: two that pinch, or one that pulls the page down from its top ──
  const apart = ([a, b]: TouchList | Touch[]) =>
    Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  let touch: {
    going: Way | null;
    fingers: number;
    apart: number;
    x: number;
    y: number;
    settled: boolean;
  } | null = null;
  listen('touchstart', (e: TouchEvent) => {
    if (touch?.settled) drop();
    const fingers = e.touches.length;
    const going = magnified() ? null : way();
    const ours = fingers === 2 || (fingers === 1 && going === 'out' && !taken(e.target, -1));
    const [{ clientX: x, clientY: y }] = e.touches;
    touch = ours
      ? { going, fingers, apart: fingers === 2 ? apart(e.touches) : 0, x, y, settled: false }
      : null;
  });
  listen('touchmove', (e: TouchEvent) => {
    if (!touch?.going || e.touches.length !== touch.fingers || !e.cancelable) return;
    const [{ clientX, clientY }] = e.touches;
    const [across, up] = [touch.x - clientX, touch.y - clientY];
    const pinch = touch.fingers === 2;
    const amount = pinch ? Math.log(apart(e.touches) / touch.apart) : up / REACH;
    if (!touch.settled) {
      if (!pinch && Math.hypot(across, up) < UNSURE) return;
      if (amount === 0) return e.preventDefault();
      // The browser keeps the pinches and scrolls that go any other way
      const sideways = !pinch && Math.abs(across) > Math.abs(up);
      if (sideways || amount > 0 !== (touch.going === 'in')) return void (touch.going = null);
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
    let going: Way | null = null;
    let free = false;
    listen('gesturestart', (e: Gesture) => {
      free = !magnified();
      going = free ? way() : null;
      if (free) e.preventDefault();
    });
    listen('gesturechange', (e: Gesture) => {
      if (free) e.preventDefault();
      if (going) pull(toward(going, Math.log(e.scale)));
    });
    listen('gestureend', (e: Gesture) => {
      if (free) e.preventDefault();
      if (going) drop();
      going = null;
    });
  }

  return () => {
    clearTimeout(quiet);
    stop.abort();
  };
}
