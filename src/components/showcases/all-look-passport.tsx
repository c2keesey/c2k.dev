import { useEffect, useRef, type CSSProperties } from 'react';
import { Plane } from 'lucide-react';

import { toInk } from '@/lib/network';
import { cn } from '@/lib/utils';
import { GAME, NATIONS, type Nation, type Page } from './all-look-game';
import { Decoded, stillness } from './demo-kit';

/** A nation's color as the tint of what it is put on, in either theme. Needs `INKED` too. */
export const inked = (nation: Nation) =>
  ({
    '--tint': NATIONS[nation].tint,
    '--tint-ink': toInk(NATIONS[nation].tint),
  }) as CSSProperties;
export const INKED = 'warm:[--tint:var(--tint-ink)]!';

/* The fine lines printed across a passport page: one rosette, drawn eleven times a little larger */
const ROSETTE = Array.from({ length: 11 }, (_, ring) => {
  const points = Array.from({ length: 181 }, (_, i) => {
    const a = (i / 180) * Math.PI * 2;
    const r = 30 + ring * 9 + (7 + ring) * Math.cos(a * 9 + ring * 0.42);
    return `${(r * Math.cos(a)).toFixed(1)} ${(r * Math.sin(a)).toFixed(1)}`;
  });
  return `M${points.join('L')}Z`;
}).join('');

/** What lies on the desk waiting to be dealt: closed, so it gives nothing away. */
export function Pile({ count }: { count: number }) {
  return (
    <div aria-hidden="true" className="absolute top-[52px] right-[22px] h-[158px] w-[112px] max-md:hidden">
      {[3, 2, 1, 0].map((i) => (
        <span
          key={i}
          style={{ rotate: `${[7, -3, 4, -6][i]}deg`, translate: `${i * 3}px ${-i * 3}px` }}
          className={cn(
            'absolute inset-0 grid place-items-center rounded-lg border border-[rgba(var(--tint),calc(0.2*var(--press)))] bg-[color-mix(in_srgb,rgb(var(--tint))_11%,var(--bg))] text-[rgba(var(--tint),calc(0.38*var(--press)))] transition-[opacity,scale] duration-500 ease-snap motion-reduce:transition-none',
            i >= count && 'scale-90 opacity-0',
          )}
        >
          {/* The mark on the cover of every passport with a chip in it */}
          <svg viewBox="0 0 48 30" fill="none" stroke="currentColor" strokeWidth="2.5" className="w-10">
            <path d="M2 2h44v26H2zM2 15h13M33 15h13" />
            <circle cx="24" cy="15" r="8" />
          </svg>
        </span>
      ))}
    </div>
  );
}

/**
 * One passport, open at the photo. It is dealt off the pile, and leaves to the left once it has
 * been stamped. The photo's credit is printed on it, so the two are never apart.
 */
export function Passport({ page: { face, tilt, stamp }, gone }: { page: Page; gone: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const stamped = !!stamp;

  // The desk gives a little when the stamp comes down
  useEffect(() => {
    if (!stamped || stillness()) return;
    ref.current!.animate(
      [{ transform: 'none' }, { transform: 'translateY(3px) scale(0.988)' }, { transform: 'none' }],
      { duration: 320, delay: 130, easing: 'cubic-bezier(.2,.8,.2,1)' },
    );
  }, [stamped]);

  return (
    <div
      aria-hidden={gone}
      inert={gone}
      style={{ rotate: gone ? '-11deg' : `${tilt}deg` }}
      className={cn(
        'absolute top-[14px] left-[10px] w-[426px] origin-[50%_70%] transition-[translate,rotate,scale,opacity] duration-700 ease-snap max-md:left-0 max-md:w-full motion-reduce:transition-none',
        'starting:translate-x-[250px] starting:translate-y-2 starting:scale-45 starting:rotate-12 starting:opacity-0 max-md:starting:translate-x-full',
        gone && '-translate-x-[115%] opacity-0 duration-600 ease-in',
      )}
    >
      <div
        ref={ref}
        className="relative overflow-hidden rounded-xl border border-[rgba(var(--tint),calc(0.24*var(--press)))] bg-[color-mix(in_srgb,rgb(var(--tint))_7%,var(--bg))] p-3.5 shadow-[0_18px_34px_-18px_rgba(0,0,0,0.55)] max-md:p-3"
      >
        <svg
          aria-hidden="true"
          viewBox="-130 -130 260 260"
          className="pointer-events-none absolute -top-10 -right-14 size-[330px]"
        >
          <path
            d={ROSETTE}
            fill="none"
            stroke="rgb(var(--tint))"
            strokeWidth="0.6"
            className="opacity-22 warm:opacity-30"
          />
        </svg>

        <div className="relative flex gap-4 max-md:gap-3">
          <img
            src={`${GAME}/${face.image}`}
            alt={stamped ? face.name : 'A portrait to place'}
            className="block size-[172px] shrink-0 rounded-md object-cover max-md:size-[132px]"
          />
          <div className="relative min-w-0 flex-1 font-mono">
            <Field label="Name" value={stamped ? face.name : null} />
            <div className="mt-2 flex gap-3">
              <div className="w-14">
                <Field label="Born" value={stamped ? String(face.born) : null} />
              </div>
              <Field
                label="Nationality"
                value={stamped ? NATIONS[face.nationality].label : null}
                nation={face.nationality}
              />
            </div>
            {stamp && <Stamp {...stamp} />}
          </div>
        </div>

        <p className="relative mt-2.5 truncate text-label text-fg-tertiary">
          Photo:{' '}
          <a href={face.source} target="_blank" rel="noopener" title={face.author} className="underline-offset-2 hover:underline">
            {face.author}
          </a>
        </p>
        <p className="relative mt-0.5 text-label text-fg-tertiary">
          {face.licenseUrl ? (
            <a href={face.licenseUrl} target="_blank" rel="noopener" className="underline-offset-2 hover:underline">
              {face.license}
            </a>
          ) : (
            face.license
          )}
          , on Wikimedia Commons
        </p>
      </div>
    </div>
  );
}

/** Blank until the stamp is down, then it decodes. */
function Field({ label, value, nation }: { label: string; value: string | null; nation?: Nation }) {
  return (
    <div className="min-w-0">
      <span className="block text-label text-fg-tertiary">{label}</span>
      <span
        style={nation && inked(nation)}
        className={cn(
          'block h-[1.5em] text-body font-semibold whitespace-nowrap text-fg-secondary max-md:text-data',
          nation && INKED,
          nation && value && 'text-[color-mix(in_srgb,rgb(var(--tint))_80%,var(--text))]',
        )}
      >
        {value ? (
          <Decoded text={value} />
        ) : (
          <span className="mt-[0.8em] block h-px w-14 bg-current opacity-25" />
        )}
      </span>
    </div>
  );
}

/** Comes down hard, a little crooked. A wrong one is struck out. */
function Stamp({ nation, ok, tilt }: NonNullable<Page['stamp']>) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (stillness()) return;
    const run = ref.current!.animate(
      [
        { transform: 'scale(2.1)', opacity: 0 },
        { transform: 'scale(1.5)', opacity: 0.5, offset: 0.4 },
        { transform: 'scale(0.95)', opacity: 1, offset: 0.72 },
        { transform: 'scale(1)', opacity: 1 },
      ],
      { duration: 260, easing: 'cubic-bezier(.5,0,.6,1)', fill: 'backwards' },
    );
    return () => run.cancel();
  }, []);

  return (
    <div
      aria-hidden="true"
      style={{ ...inked(nation), rotate: `${tilt}deg` }}
      className={cn(
        INKED,
        'absolute right-1 -bottom-1.5 size-[96px] text-[color-mix(in_srgb,rgb(var(--tint))_86%,var(--text))] max-md:-bottom-3 max-md:size-[78px]',
      )}
    >
      <div ref={ref} className="relative grid size-full place-items-center">
        <span className="absolute inset-0 rounded-full border-3 border-current bg-[rgba(var(--tint),0.12)]" />
        <span className="absolute inset-[6px] rounded-full border border-current" />
        <Plane className="absolute top-[17%] size-[17%] rotate-45 fill-current" strokeWidth={1.5} />
        <b className="relative border-y border-current px-1 text-body leading-[1.5] tracking-tight max-md:text-data">
          {NATIONS[nation].label}
        </b>
        {!ok && (
          <span className="absolute rotate-[-24deg] border-2 border-foreground bg-background/80 px-1.5 text-body font-extrabold text-foreground max-md:text-data">
            VOID
          </span>
        )}
      </div>
    </div>
  );
}
