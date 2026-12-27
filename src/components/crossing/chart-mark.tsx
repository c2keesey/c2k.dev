import { useView } from '@/hooks/use-view';
import { cn } from '@/lib/utils';

/** The water, seen from inside the web. Press it to zoom back out. */
export function ChartMark({ className }: { className?: string }) {
  const { go } = useView();
  return (
    <button
      type="button"
      data-slot="chart-mark"
      onClick={() => go('water')}
      className={cn('h-[47px] w-[84px] cursor-zoom-out rounded-md border border-(--chart-coast) text-[0.6rem] text-fg-tertiary', className)}
    >
      water
    </button>
  );
}
