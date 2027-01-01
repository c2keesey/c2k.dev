import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

// The site's own utilities (src/styles/app.css). Without this, tailwind-merge
// reads them as colors: `shadow-frost` would survive `shadow-none`, and
// `text-sunset` would drop the text color next to it.
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      shadow: ['frost', 'rest'],
      text: ['name', 'title', 'body', 'data', 'label'],
    },
    classGroups: { 'bg-clip': ['text-sunset'] },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Call this when the page has nothing better to do. Returns a way to call it off. */
export function whenIdle(work: () => void): () => void {
  // Safari has no word for it
  if (!('requestIdleCallback' in window)) {
    const timer = setTimeout(work, 200);
    return () => clearTimeout(timer);
  }
  const id = requestIdleCallback(work, { timeout: 2000 });
  return () => cancelIdleCallback(id);
}
