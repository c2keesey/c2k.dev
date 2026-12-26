// About and Lab, on the private build. Run against C2K_ENV=feature builds:
//   scripts/parity/build.sh 5412 feature
//   REF=<old site, feature build> NEW=http://localhost:5412 node scripts/parity/run.mjs private
const PHONE = { width: 390, height: 844, touch: true };
// The old tooltip lived inside each swatch; the new one floats in a portal
const about = { path: '/about', skip: ['.swatch-tooltip'], root: 'section[data-page="/about"]' };
const lab = { path: '/lab', root: 'section[data-page="/lab"]', settle: 1500 };
// History rows and file chips are left out: the old page wrote them with innerHTML,
// out of reach of its scoped styles, so they showed unstyled. They are styled now.
const current = {
  title: 'Swell report', description: 'Buoy readings next to the systems card.', source: 'claude',
  proposed_at: '2026-12-01T00:00:00Z', 
};

export default [
  { name: 'private-about', ...about },
  { name: 'private-about-warm', theme: 'warm', ...about },
  { name: 'private-about-phone', ...PHONE, ...about },
  { name: 'private-chrome', path: '/about', root: 'body', skip: ['section[data-page]'] },
  { name: 'private-chrome-phone', ...PHONE, path: '/about', root: 'body', skip: ['section[data-page]'], known: ['transition-behavior: normal → undefined'] },
  { name: 'private-lab-idle', ...lab, feature: { status: 'idle' } },
  { name: 'private-lab-proposing', ...lab, feature: { status: 'proposing', log_tail: ['reading', 'writing'] } },
  { name: 'private-lab-review', ...lab, feature: { status: 'pending_review', interactive: true, current } },
  { name: 'private-lab-review-keep', ...lab, feature: { status: 'pending_review', interactive: true, current }, steps: (page) => page.getByRole('button', { name: 'Keep' }).click() },
  { name: 'private-lab-accepting', ...lab, feature: { status: 'accepting' } },
].map((s) => ({ private: true, ...s }));
