import { showcase } from '../showcase.mjs';

// The old site had two copies of this map with one id, so the one in the
// project network was dead: no points, no query line. Both run now, so
// everything below the map sits a line lower and `live` skips those boxes.
export default showcase('maia', '.maia-showcase', {
  live: ['maia-', 'mn-card', 'mn-desc'],
});
