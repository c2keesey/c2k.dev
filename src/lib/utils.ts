import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

// The site's own utilities (src/styles/app.css). Without this, tailwind-merge
// reads them as colors: `shadow-frost` would survive `shadow-none`, and
// `text-sunset` would drop the text color next to it.
const twMerge = extendTailwindMerge({
  extend: {
    theme: { shadow: ['frost', 'rest'] },
    classGroups: { 'bg-clip': ['text-sunset'] },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
