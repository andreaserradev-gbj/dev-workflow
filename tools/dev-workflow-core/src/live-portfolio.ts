import { access } from 'fs/promises';
import { resolve } from 'path';
import type { CliOverrides, Feature, Project } from './types.js';
import { parseFeature } from './parser.js';
import { scanProjects } from './scanner.js';
import { DashboardState } from './state.js';
import {
  createWatcher,
  watchConfig,
  type ConfigWatcher,
  type Watcher,
  type WatcherCallbacks,
  type WatcherOptions,
} from './watcher.js';

export const DEFAULT_FULL_RESCAN_INTERVAL_MS = 5 * 60 * 1000;

export type PortfolioEvent =
  | { type: 'feature_updated'; project: string; feature: string; data: Feature }
  | { type: 'feature_added'; project: string; feature: Feature }
  | { type: 'feature_removed'; project: string; feature: string }
  | {
      type: 'full_refresh';
      projects: Project[];
      reason: 'config_reload' | 'periodic_rescan' | 'manual_refresh';
    };

export type PortfolioListener = (event: PortfolioEvent) => void;

export interface LivePortfolioOptions {
  /** Watch dashboard config.json for scanDirs edits and reload automatically. Defaults to false. */
  watchConfig?: boolean;
  /** CLI overrides passed through to watchConfig so `--scan` takes precedence over config edits. */
  cliOverrides?: CliOverrides;
  /** Explicit config.json path for watchConfig (defaults to lazy getConfigPath()). */
  configPath?: string;
  /** Periodic full-rescan interval in ms (sleep/wake safety net). Defaults to 5 min; 0 disables. */
  fullRescanIntervalMs?: number;
  /** Options forwarded to createWatcher (debounceMs, rescanIntervalMs). */
  watcherOptions?: WatcherOptions;
  /** Optional error hook for background operations (watcher, periodic rescan, config reload). */
  onError?: (err: unknown, context: 'watcher' | 'periodic_rescan' | 'config_reload') => void;
}

export interface LivePortfolio {
  readonly state: DashboardState;
  readonly projectCount: number;
  readonly featureCount: number;
  getScanDirs(): string[];
  getProjects(): Project[];
  getProject(nameOrPath: string): Project | null;
  getFeature(projectName: string, featureName: string): Feature | null;
  subscribe(listener: PortfolioListener): () => void;
  /** Force a full rescan of the current scanDirs and emit `full_refresh` (`manual_refresh`). */
  refresh(): Promise<Project[]>;
  /** Filter out projects whose `.dev` and `.dev-archive` directories no longer exist on disk. */
  pruneMissingProjects(): Promise<Project[]>;
  /** Stop file/config watchers, clear periodic timers, and unsubscribe all listeners. */
  close(): Promise<void>;
}

/**
 * Filter out projects whose `.dev` and `.dev-archive` directories no longer exist
 * on disk, pruning them from `state` so callers don't serve ghost projects before
 * the watcher catches up.
 */
export async function pruneMissingProjectsFromState(state: DashboardState): Promise<Project[]> {
  const projects = state.getProjects();
  const alive: Project[] = [];

  for (const project of projects) {
    let hasDevDir = false;
    try {
      await access(resolve(project.path, '.dev'));
      hasDevDir = true;
    } catch {
      // .dev doesn't exist
    }
    if (!hasDevDir) {
      try {
        await access(resolve(project.path, '.dev-archive'));
        hasDevDir = true;
      } catch {
        // .dev-archive doesn't exist either
      }
    }
    if (hasDevDir) {
      alive.push(project);
    } else {
      state.removeProject(project.path);
    }
  }

  return alive;
}

/**
 * Deep live portfolio runtime shared by the web dashboard server and the TUI.
 * Owns initial scanning, sorted DashboardState, `.dev/` + `.dev-archive/`
 * watching, optional `config.json` watching, 5-minute sleep/wake diffing
 * rescans, dead-project pruning, and structured event dispatch.
 *
 * Transport/UI concerns (WebSocket broadcasting, debounced wiki regeneration,
 * server-local terminal config cache) stay with each consumer.
 */
export async function createLivePortfolio(
  scanDirs: string[],
  options: LivePortfolioOptions = {},
): Promise<LivePortfolio> {
  const state = new DashboardState();
  const listeners = new Set<PortfolioListener>();
  let currentScanDirs = [...scanDirs];
  let closed = false;
  let featureWatcher: Watcher | null = null;
  let configWatcher: ConfigWatcher | null = null;
  let rescanTimer: ReturnType<typeof setInterval> | null = null;

  function emit(event: PortfolioEvent): void {
    if (closed) return;
    for (const listener of listeners) {
      listener(event);
    }
  }

  async function parseWatchedFeature(
    projectPath: string,
    featureName: string,
    archived: boolean,
  ): Promise<Feature> {
    const subdir = archived ? '.dev-archive' : '.dev';
    const featureDir = resolve(projectPath, subdir, featureName);
    const feature = await parseFeature(featureDir, featureName);
    if (archived) feature.status = 'archived';
    return feature;
  }

  const watcherCallbacks: WatcherCallbacks = {
    onFeatureUpdated: async (projectPath, featureName, archived) => {
      if (closed) return;
      try {
        const feature = await parseWatchedFeature(projectPath, featureName, archived);
        if (closed) return;
        if (state.getFeature(projectPath, featureName)) {
          state.updateFeature(projectPath, featureName, feature);
        } else {
          state.addFeature(projectPath, feature);
        }
        emit({
          type: 'feature_updated',
          project: projectPath,
          feature: featureName,
          data: feature,
        });
      } catch (err) {
        options.onError?.(err, 'watcher');
      }
    },
    onFeatureAdded: async (projectPath, featureName, archived) => {
      if (closed) return;
      try {
        const feature = await parseWatchedFeature(projectPath, featureName, archived);
        if (closed) return;
        state.addFeature(projectPath, feature);
        emit({
          type: 'feature_added',
          project: projectPath,
          feature,
        });
      } catch (err) {
        options.onError?.(err, 'watcher');
      }
    },
    onFeatureRemoved: (projectPath, featureName) => {
      if (closed) return;
      state.removeFeature(projectPath, featureName);
      emit({
        type: 'feature_removed',
        project: projectPath,
        feature: featureName,
      });
    },
  };

  async function startFeatureWatcher(dirs: string[]): Promise<Watcher | null> {
    try {
      return await createWatcher(dirs, watcherCallbacks, options.watcherOptions);
    } catch (err) {
      // Degrade gracefully (e.g. EMFILE): initial scan and manual refresh still work.
      options.onError?.(err, 'watcher');
      return null;
    }
  }

  // Initial scan — errors here propagate so callers (e.g. TUI error phase) can handle them.
  const initialProjects = await scanProjects(currentScanDirs);
  state.setProjects(initialProjects);

  // Start .dev / .dev-archive watcher
  featureWatcher = await startFeatureWatcher(currentScanDirs);

  // Optional config.json watcher — reloads scanDirs and emits `full_refresh` (`config_reload`).
  if (options.watchConfig) {
    configWatcher = watchConfig(
      options.cliOverrides ?? {},
      currentScanDirs,
      async (newDirs) => {
        if (closed) return;
        try {
          const prevWatcher = featureWatcher;
          featureWatcher = null;
          if (prevWatcher) await prevWatcher.close();
          if (closed) return;

          currentScanDirs = [...newDirs];
          const projects = await scanProjects(currentScanDirs);
          if (closed) return;

          state.setProjects(projects);
          const nextWatcher = await startFeatureWatcher(currentScanDirs);
          if (closed) {
            if (nextWatcher) await nextWatcher.close();
            return;
          }
          featureWatcher = nextWatcher;

          emit({
            type: 'full_refresh',
            projects: state.getProjects(),
            reason: 'config_reload',
          });
        } catch (err) {
          options.onError?.(err, 'config_reload');
        }
      },
      options.configPath,
    );
  }

  // Periodic full rescan — safety net for missed fs.watch events (e.g. macOS sleep/wake).
  const fullRescanIntervalMs = options.fullRescanIntervalMs ?? DEFAULT_FULL_RESCAN_INTERVAL_MS;
  if (fullRescanIntervalMs > 0) {
    rescanTimer = setInterval(async () => {
      if (closed) return;
      try {
        const before = JSON.stringify(state.getProjects());
        const projects = await scanProjects(currentScanDirs);
        if (closed) return;
        state.setProjects(projects);
        const afterProjects = state.getProjects();
        if (before !== JSON.stringify(afterProjects)) {
          emit({
            type: 'full_refresh',
            projects: afterProjects,
            reason: 'periodic_rescan',
          });
        }
      } catch (err) {
        options.onError?.(err, 'periodic_rescan');
      }
    }, fullRescanIntervalMs);
  }

  return {
    state,
    get projectCount() {
      return state.projectCount;
    },
    get featureCount() {
      return state.featureCount;
    },
    getScanDirs: () => [...currentScanDirs],
    getProjects: () => state.getProjects(),
    getProject: (nameOrPath) => state.getProject(nameOrPath),
    getFeature: (projectName, featureName) => state.getFeature(projectName, featureName),
    subscribe(listener: PortfolioListener): () => void {
      if (closed) return () => {};
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    async refresh(): Promise<Project[]> {
      if (closed) return state.getProjects();
      const projects = await scanProjects(currentScanDirs);
      if (closed) return state.getProjects();
      state.setProjects(projects);
      const sorted = state.getProjects();
      emit({
        type: 'full_refresh',
        projects: sorted,
        reason: 'manual_refresh',
      });
      return sorted;
    },
    pruneMissingProjects(): Promise<Project[]> {
      return pruneMissingProjectsFromState(state);
    },
    async close(): Promise<void> {
      if (closed) return;
      closed = true;
      if (rescanTimer) {
        clearInterval(rescanTimer);
        rescanTimer = null;
      }
      listeners.clear();
      const pending: Promise<void>[] = [];
      if (configWatcher) {
        const cw = configWatcher;
        configWatcher = null;
        pending.push(cw.close());
      }
      if (featureWatcher) {
        const fw = featureWatcher;
        featureWatcher = null;
        pending.push(fw.close());
      }
      await Promise.all(pending);
    },
  };
}
