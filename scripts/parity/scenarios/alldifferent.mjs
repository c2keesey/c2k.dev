import { showcase } from '../showcase.mjs';

const FACES = ['british', 'german', 'french', 'british', 'german', 'french', 'british'].map(
  (nationality, i) => ({
    id: `f${i}`, nationality, name: `Person ${i}`, born: 1950 + i, image: `img/${i}.png`,
    author: `Author ${i}`, license: 'CC BY-SA 4.0', source: `https://example.com/${i}`,
  }),
);
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

// Deal the same five people on both sides, and hold or skip the pause after a stamp
const deal = async (page, card, pause) => {
  await page.route('https://alllookdifferent.c2k.page/**', (r) =>
    r.request().url().endsWith('faces.json')
      ? r.fulfill({ json: FACES, headers: { 'access-control-allow-origin': '*' } })
      : r.fulfill({ body: PIXEL, contentType: 'image/png' }),
  );
  await page.evaluate((ms) => {
    Math.random = () => 0;
    const real = window.setTimeout;
    window.setTimeout = (fn, t, ...a) => real(fn, t === 1300 || t === 1900 ? ms : t, ...a);
  }, pause);
  await card.getByRole('button', { name: /Start the check|Start guessing/ }).click();
  await card.getByText(/Who issued this passport|What’s your guess/).waitFor();
};
const stamp = (nation, { rounds = 1, pause = 1e6 } = {}) => async (page, card) => {
  await deal(page, card, pause);
  for (let i = 0; i < rounds; i++) {
    await card.getByRole('button', { name: nation, exact: true }).click();
    await page.waitForTimeout(150);
  }
  await page.mouse.move(2, 2);
};

export default showcase('alldifferent', '.ald-showcase', {
  // The start button is hidden while a round is on, so its label does not show
  known: ['text: "Opening the desk…" → "Start the check"'],
  extra: {
    asking: { steps: (page, card) => deal(page, card, 1e6) },
    british: { steps: stamp('British') },
    german: { steps: stamp('German') },
    'french-warm': { theme: 'warm', steps: stamp('French') },
    done: { steps: stamp('German', { rounds: 5, pause: 20 }) },
    failed: {
      steps: async (page, card) => {
        await page.route('https://alllookdifferent.c2k.page/**', (r) => r.fulfill({ status: 503 }));
        await card.getByRole('button', { name: /Start the check|Start guessing/ }).click();
        await card.getByRole('button', { name: 'Try again' }).waitFor();
      },
    },
  },
});
