/**
 * Site map for the new shell. While the rebuild is in progress, ported pages live
 * under /next so the legacy site at / keeps working. Swapping over = set BASE to ''
 * and move src/pages/next/* up a level.
 *
 * There is no navbar: home and the project network are one page, so there is nowhere
 * to navigate to.
 */
export const BASE = '/next';


export const THEME_STORAGE_KEY = 'c2k-theme'; // shared with the legacy ThemeToggle
