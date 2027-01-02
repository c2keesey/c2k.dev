/**
 * The water close up, as the page opens: a few big swells running down the window. The page is
 * served with them as plain drawings that the browser slides along (opening.astro), and the map's
 * own water is drawn the same way at first (water.ts), so one can take over from the other.
 */

/** Seconds a swell takes to get down the window. About what the map's own do, this close. */
export const TRIP = 12;
/** Where a swell starts and ends, as shares of the window's height */
export const FROM = -0.2;
export const TO = 1.2;

/** Where each is when the page opens, as a share of the way, and how heavy, 0 to 1 */
export const CRESTS = [
  { at: 0.02, weight: 1 },
  { at: 0.14, weight: 0.3 },
  { at: 0.29, weight: 0.75 },
  { at: 0.42, weight: 0.15 },
  { at: 0.55, weight: 0.95 },
  { at: 0.71, weight: 0.45 },
  { at: 0.84, weight: 0.7 },
];

/** How far the bends in the swells slide across on the way down, in window widths */
export const SLIDE = 0.14;
/** The bends themselves: height in px, turns across the window, and where the turn starts */
export const BENDS = [
  [13, 0.55, 0.4],
  [5, 1.3, 2],
] as const;

/** How far a swell bends down at `u` of the way across the window, px */
export const bend = (u: number) => BENDS.reduce((y, [high, turns, start]) => y + high * Math.sin(2 * Math.PI * turns * u + start), 0);

/** Half the width of a line in px, how solid it is, and the glow behind it */
export const lineOf = (weight: number) => ({
  half: (0.3 + 1.35 * weight) * 1.9,
  solid: 0.42 + 0.58 * weight,
  glow: 0.03 + 0.15 * weight,
  length: (2 + 13 * weight) * 8,
});

/** C2K in Satoshi Bold, in thousandths of its size, and what the 2 goes through to become a C */
export const ASCENT = 1010;
export const BODY = 1250;
export const GLYPHS = {
  C: { wide: 759, d: 'M390 12Q230 12 134 -90Q39 -193 39 -365Q39 -535 137 -639Q235 -743 396 -743Q526 -743 615 -673Q704 -603 723 -485H588Q569 -549 518 -584Q466 -620 393 -620Q292 -620 232 -552Q173 -483 173 -366Q173 -250 233 -180Q293 -111 393 -111Q467 -111 520 -147Q574 -183 592 -244H725Q704 -129 612 -58Q520 12 390 12Z' },
  2: { wide: 589, d: 'M553 -1 46 0V-96L285 -298Q360 -362 388 -405Q417 -448 417 -500Q417 -562 385 -596Q353 -630 295 -630Q235 -630 200 -590Q165 -550 164 -480H37Q38 -600 108 -672Q179 -744 295 -744Q412 -744 480 -681Q548 -618 548 -507Q548 -433 508 -370Q468 -308 381 -233L249 -120H553Z' },
  K: { wide: 674, d: 'M209 -731V-347L505 -731H656L414 -419L659 0H511L330 -311L209 -156V0H81V-731Z' },
  8: { wide: 641, d: 'M42 -207Q42 -272 76 -322Q110 -371 167 -393Q68 -438 68 -548Q68 -635 138 -690Q209 -744 322 -744Q435 -744 504 -690Q573 -635 573 -546Q573 -435 472 -393Q530 -373 564 -323Q599 -273 599 -207Q599 -108 523 -48Q447 12 320 12Q193 12 118 -48Q42 -107 42 -207ZM184 -537Q184 -491 221 -464Q258 -437 320 -437Q382 -437 418 -464Q454 -490 454 -536Q454 -582 418 -608Q382 -635 320 -635Q258 -635 221 -608Q184 -582 184 -537ZM321 -101Q391 -101 432 -132Q473 -163 473 -216Q473 -269 432 -300Q391 -331 320 -331Q249 -331 208 -300Q167 -269 167 -216Q167 -163 208 -132Q250 -101 321 -101Z' },
  '#': { wide: 719, d: 'M64 -303H159L184 -427H74L97 -541H206L243 -731H364L327 -541H454L491 -731H612L575 -541H678L655 -427H553L529 -303H643L620 -189H507L470 0H349L386 -189H258L221 0H100L137 -189H41ZM280 -303H408L432 -427H305Z' },
  6: { wide: 620, d: 'M147 -516 305 -731H451L276 -498Q305 -506 331 -506Q444 -506 514 -435Q584 -364 584 -252Q584 -136 507 -62Q430 13 312 13Q194 13 115 -64Q36 -140 36 -253Q36 -318 60 -374Q85 -431 147 -516ZM167 -252Q167 -185 208 -143Q248 -101 312 -101Q374 -101 414 -143Q455 -185 455 -252Q455 -318 415 -360Q375 -401 312 -401Q247 -401 207 -360Q167 -318 167 -252Z' },
};
export const MARK = ['C', '2', 'K'] as const;
/** Christopher Carson Keesey is two Cs and a K */
export const DECODE = ['2', '#', '8', '6', 'C'] as const;

/** Where the mark floats, as a share of the window's height */
const AFLOAT = 0.5;

/**
 * How the letters ride the swells going under them, as the steps of an animation as long as a
 * trip: up and tipped back as one comes, level on top of it, tipped forward as it leaves.
 */
export function ride(steps = 48) {
  const over = CRESTS.map(({ at, weight }) => ({ when: ((AFLOAT - FROM) / (TO - FROM) - at + 1) % 1, weight }));
  const height = (t: number) =>
    over.reduce((y, { when, weight }) => {
      const off = ((t - when + 1.5) % 1) - 0.5;
      return y + (0.25 + 0.75 * weight) * Math.exp(-((off / 0.045) ** 2));
    }, 0);
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const tip = (height(t + 0.004) - height(t - 0.004)) / 0.008;
    return { at: 100 * t, up: height(t), tip: tip / 20 };
  });
}
