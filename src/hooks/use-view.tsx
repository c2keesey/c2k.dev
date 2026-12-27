import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

/** The home page is one chart. Out on the water, or zoomed in on the project web. */
export type View = 'water' | 'web';

export const PATHS: Record<View, string> = { water: '/', web: '/projects' };

const readPath = (): View => (location.pathname.startsWith(PATHS.web) ? 'web' : 'water');

interface ViewState {
  /** Null until the URL is read */
  view: View | null;
  go: (view: View) => void;
}

const ViewContext = createContext<ViewState>({ view: null, go: () => {} });

export const useView = () => useContext(ViewContext);

/** Each view has its own address, so the browser's Back button zooms out again. */
export function ViewProvider({ children }: { children: ReactNode }) {
  const [view, setView] = useState<View | null>(null);

  useEffect(() => {
    const read = () => setView(readPath());
    read();
    window.addEventListener('popstate', read);
    return () => window.removeEventListener('popstate', read);
  }, []);

  const go = useCallback((next: View) => {
    if (next === readPath()) return setView(next);
    // Leaving the web the way it was entered keeps Back from bouncing between the two. Only
    // this page load's own steps count: past a reload, going back would load the page again.
    const visit = performance.timeOrigin;
    if (next === 'water' && history.state?.zoomedBy === visit) return history.back();
    history.pushState(next === 'web' ? { zoomedBy: visit } : null, '', PATHS[next]);
    setView(next);
  }, []);

  const value = useMemo(() => ({ view, go }), [view, go]);
  return <ViewContext.Provider value={value}>{children}</ViewContext.Provider>;
}
