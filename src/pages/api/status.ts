import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

import type { OnlineStatus } from '@/hooks/use-site-data';

export const prerender = false;

// Agent Console runs on the same machine as this site and writes these numbers to a
// file once a minute. This site is public and the console's API is not, so the site
// reads the file and never holds a token.
const STATUS_FILE =
  process.env.C2K_STATUS_FILE || join(homedir(), 'repos/agent-console/data/public-status.json');

/** Three missed writes and the console counts as offline. */
const MAX_AGE_MS = 3 * 60_000;

interface Readings {
  observedAt: string;
  cpuPercent: number;
  memoryPercent: number;
  uptimeSec: number;
  services: { running: number; total: number };
  jobs: { ok: number; failing: number; total: number };
}

function formatUptime(seconds: number) {
  const hours = Math.floor(seconds / 3600);
  const days = Math.floor(hours / 24);
  return days > 0 ? `${days}d ${hours % 24}h` : `${hours}h ${Math.floor(seconds / 60) % 60}m`;
}

/** Copies known numbers one by one, so nothing else in the file can reach the page. */
function toStatus({ cpuPercent, memoryPercent, uptimeSec, services, jobs }: Readings): OnlineStatus {
  const numbers = [
    cpuPercent, memoryPercent, uptimeSec,
    services.running, services.total, jobs.ok, jobs.failing, jobs.total,
  ];
  if (!numbers.every(Number.isFinite)) throw new Error('incomplete reading');

  const down = services.running < services.total || jobs.failing > 0;
  return {
    status: 'online',
    overall: down ? 'red' : jobs.ok < jobs.total ? 'yellow' : 'green',
    cpu: cpuPercent,
    memory: memoryPercent,
    uptime: formatUptime(uptimeSec),
    services: { running: services.running, total: services.total },
    crons: { ok: jobs.ok, error: jobs.failing, total: jobs.total },
  };
}

async function readStatus(): Promise<OnlineStatus | { status: 'offline' }> {
  try {
    const readings = JSON.parse(await readFile(STATUS_FILE, 'utf8')) as Readings;
    const age = Date.now() - Date.parse(readings.observedAt);
    if (!(age < MAX_AGE_MS)) return { status: 'offline' };
    return toStatus(readings);
  } catch {
    return { status: 'offline' };
  }
}

export async function GET() {
  return new Response(JSON.stringify(await readStatus()), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' },
  });
}
