/**
 * Company work may show on the page under this one word. Nothing else about it leaves the
 * server: no repo, branch or person's name, and no commit message.
 */
export const COMPANY = 'MAIA';

/** Whether any of a repo's owner, name or description says it is the company's */
export const isCompany = (...words: (string | null | undefined)[]) =>
  words.some((word) => /maia/i.test(word ?? ''));
