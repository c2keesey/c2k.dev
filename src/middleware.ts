import { defineMiddleware } from 'astro:middleware';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { METADATA } from './lib/metadata';
import { isPrivate } from './lib/env';

const panelRoutes = new Set([
  '/projects',
  ...(isPrivate ? ['/about', '/lab'] : []),
]);
let indexHtml: string | null = null;

function getIndexHtml(): string {
  if (!indexHtml) {
    indexHtml = readFileSync(join(process.cwd(), 'dist/client/index.html'), 'utf-8');
  }
  return indexHtml!;
}

export const onRequest = defineMiddleware(async (context, next) => {
  // Serve index.html for panel routes — client JS handles panel switching
  if (panelRoutes.has(context.url.pathname)) {
    const html = getIndexHtml();
    const page = context.url.pathname === '/projects'
      ? html.replace(METADATA.water.title, METADATA.web.title)
            .replace(METADATA.water.description, METADATA.web.description)
      : html;
    return new Response(page, {
      status: 200,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
      },
    });
  }

  const response = await next();
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('X-Frame-Options', 'DENY');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  return response;
});
