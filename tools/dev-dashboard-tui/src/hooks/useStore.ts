import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createLivePortfolio, type LivePortfolio } from 'dev-workflow-core/live';
import type { Feature, FeatureStatus, Project } from 'dev-workflow-core/types';

// The filter pills the portfolio exposes: the catch-all plus the four statuses
// worth isolating and the archived view. A curated subset of FeatureStatus —
// 'checkpoint-only' / 'no-prd' / 'empty' surface under 'all' rather than as
// their own pills. Single source shared by the store and the FilterPills UI.
export const FILTER_KEYS = ['all', 'active', 'gate', 'stale', 'complete', 'archived'] as const;
export type FilterKey = (typeof FILTER_KEYS)[number];

export type StorePhase = 'loading' | 'ready' | 'error';

export interface Store {
  phase: StorePhase;
  error: string | null;
  /** All projects, recency-sorted (rail order). Unfiltered. */
  projects: Project[];
  /** Projects whose features match the active filter; empty projects dropped. */
  filteredProjects: Project[];
  filter: FilterKey;
  setFilter: (filter: FilterKey) => void;
  /** Highlighted project — index into filteredProjects (clamped on read). */
  selectedProjectIndex: number;
  setSelectedProjectIndex: (index: number) => void;
  /** Highlighted feature — index into the selected project's filtered features (clamped on read). */
  selectedFeatureIndex: number;
  setSelectedFeatureIndex: (index: number) => void;
  selectedProject: Project | null;
  selectedFeature: Feature | null;
  /** Force a rescan (manual refresh; the live watcher and periodic net also drive this). */
  reload: () => void;
  /**
   * Monotonic scan counter — bumps on every portfolio update (manual reload,
   * watcher event, config reload, or the periodic safety net). Thread it into
   * useFeatureDetail so the open detail pane rebuilds when the selected
   * feature's files change on disk without its identity changing.
   */
  revision: number;
}

/**
 * Whether a feature belongs in the given filter view. 'all' hides archived (it
 * has its own pill); 'archived' shows only archived; a status pill matches
 * exactly. This diverges deliberately from the web 'all' (which folds archived
 * into a separate section) — pill-per-view is the simpler terminal model.
 */
function matchesFilter(status: FeatureStatus, filter: FilterKey): boolean {
  if (filter === 'all') return status !== 'archived';
  return status === filter;
}

/** Project list with each project's features narrowed to the filter; projects left empty are dropped. */
export function filterProjects(projects: Project[], filter: FilterKey): Project[] {
  return projects
    .map((project) => ({
      ...project,
      features: project.features.filter((f) => matchesFilter(f.status, filter)),
    }))
    .filter((project) => project.features.length > 0);
}

/** Feature count per filter pill, over all projects. Mirrors matchesFilter: 'all' counts non-archived. */
export function filterCounts(projects: Project[]): Record<FilterKey, number> {
  const counts: Record<FilterKey, number> = {
    all: 0,
    active: 0,
    gate: 0,
    stale: 0,
    complete: 0,
    archived: 0,
  };
  for (const project of projects) {
    for (const feature of project.features) {
      for (const key of FILTER_KEYS) {
        if (matchesFilter(feature.status, key)) counts[key] += 1;
      }
    }
  }
  return counts;
}

/**
 * Portfolio store backed by `LivePortfolio` from `dev-workflow-core/live`:
 * handles initial scan, recency-sorted projects, `.dev/` live watching,
 * 5-minute sleep/wake diffing rescans, optional `config.json` reload, plus
 * active filter and rail/list selection.
 */
export function useStore(scanDirs: string[], options?: { watchConfig?: boolean }): Store {
  const [phase, setPhase] = useState<StorePhase>('loading');
  const [error, setError] = useState<string | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [filter, setFilter] = useState<FilterKey>('all');
  const [selectedProjectIndex, setSelectedProjectIndex] = useState(0);
  const [selectedFeatureIndex, setSelectedFeatureIndex] = useState(0);
  const [revision, setRevision] = useState(0);
  const [retryNonce, setRetryNonce] = useState(0);

  const portfolioRef = useRef<LivePortfolio | null>(null);
  const watchConfig = options?.watchConfig ?? false;

  // Join to a stable primitive so a fresh scanDirs array reference per render
  // does not recreate the portfolio; only a real change to the dirs does.
  const scanKey = scanDirs.join('\n');

  useEffect(() => {
    let cancelled = false;
    let unsubscribe: (() => void) | null = null;
    let activePortfolio: LivePortfolio | null = null;

    createLivePortfolio(scanDirs, { watchConfig })
      .then((portfolio) => {
        // Unmounted before initial scan + watcher finished — close immediately
        // so no fs handles or timers leak.
        if (cancelled) {
          void portfolio.close();
          return;
        }
        activePortfolio = portfolio;
        portfolioRef.current = portfolio;
        setProjects(portfolio.getProjects());
        setError(null);
        setPhase('ready');

        unsubscribe = portfolio.subscribe(() => {
          if (cancelled) return;
          setProjects(portfolio.getProjects());
          setRevision((r) => r + 1);
        });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : String(err));
        // Keep the last good render on a background failure; only fall to the
        // error screen when the very first scan has nothing to show yet.
        setPhase((p) => (p === 'loading' ? 'error' : p));
      });

    return () => {
      cancelled = true;
      if (unsubscribe) unsubscribe();
      if (activePortfolio) {
        if (portfolioRef.current === activePortfolio) {
          portfolioRef.current = null;
        }
        void activePortfolio.close();
      }
    };
  }, [scanKey, watchConfig, retryNonce]);

  const reload = useCallback(() => {
    const portfolio = portfolioRef.current;
    if (portfolio) {
      void portfolio.refresh().catch((err: unknown) => {
        setError(err instanceof Error ? err.message : String(err));
      });
    } else {
      setRetryNonce((n) => n + 1);
    }
  }, []);

  const filteredProjects = useMemo(() => filterProjects(projects, filter), [projects, filter]);

  const selectedProject =
    filteredProjects.length > 0
      ? filteredProjects[Math.min(selectedProjectIndex, filteredProjects.length - 1)]
      : null;

  const features = selectedProject?.features ?? [];
  const selectedFeature =
    features.length > 0 ? features[Math.min(selectedFeatureIndex, features.length - 1)] : null;

  return {
    phase,
    error,
    projects,
    filteredProjects,
    filter,
    setFilter,
    selectedProjectIndex,
    setSelectedProjectIndex,
    selectedFeatureIndex,
    setSelectedFeatureIndex,
    selectedProject,
    selectedFeature,
    reload,
    revision,
  };
}
