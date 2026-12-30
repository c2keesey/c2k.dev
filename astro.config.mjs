// @ts-check
import { readFile, writeFile } from 'node:fs/promises';
import { defineConfig } from 'astro/config';
import node from '@astrojs/node';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';

/**
 * Names the page's scripts in its head. Astro leaves them to be found at the bottom of the page,
 * after the styles are in, and only then what they import: two more trips to a server that can
 * be a tenth of a second away.
 *
 * @returns {import('astro').AstroIntegration}
 */
const preloadScripts = () => ({
  name: 'preload-scripts',
  hooks: {
    'astro:build:done': async ({ dir }) => {
      const page = new URL('index.html', dir);
      const html = await readFile(page, 'utf8');
      const found = new Set([...html.matchAll(/(?:component|renderer)-url="([^"]+)"/g)].map((m) => m[1]));
      for (const script of found) {
        const code = await readFile(new URL(`.${script}`, dir), 'utf8');
        for (const [, name] of code.matchAll(/(?:from|import)\s*"\.\/([^"]+\.js)"/g)) found.add(`/_astro/${name}`);
      }
      const links = [...found].map((href) => `<link rel="modulepreload" href="${href}" fetchpriority="low">`).join('');
      // Ahead of the styles, which are most of the head
      await writeFile(page, html.replace(/<style|<\/head>/, (at) => links + at));
    },
  },
});

// https://astro.build/config
export default defineConfig({
  adapter: node({ mode: 'standalone' }),
  integrations: [react(), preloadScripts()],
  // One trip less before anything can be painted, and it all comes back as a 304 the next time
  build: { inlineStylesheets: 'always' },
  vite: {
    plugins: [tailwindcss()],
  },
});
