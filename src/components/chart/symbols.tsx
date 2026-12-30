import { cn } from '@/lib/utils';

/*
 * Pictures of the places I mark, drawn the way a chart draws a landmark that can be seen from
 * the water. Each stands on 0, 0 in pixels and takes the color of the text around it. On the
 * map and in the legend they are the same drawing.
 */

/** What shows through a symbol. It lights up when the landmark is pointed at. */
const OPENING =
  'fill-(--chart-land) transition-[fill] duration-300 group-hover/landmark:fill-foreground group-focus-visible/landmark:fill-foreground';

/** Sather Tower at Berkeley, which everyone calls the Campanile: 45 tall */
export function Campanile({ className }: { className?: string }) {
  return (
    <g className={cn('fill-current', className)}>
      {/* The steps, the shaft, the belfry between its two cornices, and the spire */}
      <path d="M-7 0V-2H-5.5V-4H-4.5V-27H-5.5V-28.5H-4.8V-35.5H-5.8V-37H-3.4L-.5 -45H.5L3.4 -37H5.8V-35.5H4.8V-28.5H5.5V-27H4.5V-4H5.5V-2H7V0Z" />
      {/* An obelisk at each corner of the balcony */}
      <path d="M-5.6 -36.5L-5 -40L-4.4 -36.5ZM4.4 -36.5L5 -40L5.6 -36.5Z" />
      <g className={OPENING}>
        {[-3.4, -0.8, 1.8].map((x) => (
          <path key={x} d={`M${x} -29.2V-33.2a.8 .8 0 0 1 1.6 0V-29.2Z`} />
        ))}
        <circle cy="-23.4" r="2.1" />
      </g>
    </g>
  );
}

/** The mark from MAIA's logo: 28 wide */
export function MaiaMark({ className }: { className?: string }) {
  return (
    <path
      transform="scale(.2333) translate(-60.26 -100)"
      className={cn('fill-current', className)}
      d="M119.13,86.2L67.9,4.23c-1.66-2.65-4.52-4.23-7.64-4.23s-5.98,1.58-7.64,4.23L1.4,86.19c-2.08,3.32-1.82,7.42.66,10.46,2.47,3.04,6.44,4.13,10.12,2.76l38.4-15.74c6.21-2.54,13.05-2.55,19.26,0l38.44,15.72.11.04c1.03.38,2.1.58,3.17.58,2.69,0,5.21-1.22,6.93-3.34,2.47-3.04,2.73-7.15.65-10.47ZM58.45,46.38l-4.43-7.14-29.08,46.79-15.42,6.33c-.84.29-1.38-.17-1.63-.47-.25-.31-.59-.95-.11-1.72l13.96-22.32c.81-1.29,2.19-2.02,3.63-2.02.54,0,1.1.1,1.63.32l5.32,2.17,4.03-6.48-8.64-3.54,20.95-33.51,23.74,38.25.1.17,7.07-2.89-14.87-23.97,7.18-11.56,20.91,33.46-30.57,12.53c-1.29.53-2.72.53-4.01,0l-11.88-4.86,12.14-19.54ZM53.1,17.68l5.91-9.45c.38-.61.95-.7,1.26-.7s.87.09,1.25.7l5.9,9.45-5.88,9.46c-.28.45-.76.71-1.28.71h0c-.53,0-1.01-.27-1.28-.71l-5.87-9.46ZM50.25,75.66l-13.43,5.51,5.45-8.77,7.97,3.26ZM112.63,91.91h0c-.19.24-.73.77-1.6.46l-15.51-6.34-10.28-16.57,8.25-3.38c1.94-.79,4.15-.08,5.26,1.7l14,22.41c.48.77.14,1.41-.11,1.72ZM78.17,72.36l5.47,8.82-13.51-5.52,8.04-3.3Z"
    />
  );
}
