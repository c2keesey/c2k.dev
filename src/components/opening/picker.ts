/**
 * Only for choosing between the takes: which one the page opens on, as picked with the buttons
 * (picker.astro) or by the address, `?opening=line`. The page runs this in its head, so it is
 * written into the HTML and can use nothing from outside.
 */
export function pickTake() {
  const names = ['swell', 'print', 'shore', 'line'];
  const asked = new URLSearchParams(location.search).get('opening') ?? localStorage.getItem('c2k-opening');
  document.documentElement.dataset.take = names.includes(asked!) ? asked! : 'print';
  // Keep it up for a while, to get a good look at it
  if (sessionStorage.getItem('c2k-opening-slow')) document.documentElement.dataset.held = '7000';
}
