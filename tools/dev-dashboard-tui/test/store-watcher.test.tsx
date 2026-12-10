import { Text } from 'ink';
import { render } from 'ink-testing-library';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Project } from 'dev-workflow-core/types';
import type {
  LivePortfolio,
  PortfolioEvent,
  PortfolioListener,
} from 'dev-workflow-core/live';

// Mock createLivePortfolio so useStore's live-refresh, reload, error, and
// teardown wiring is exercised with no fs and controllable events. Real timers
// + vi.waitFor drive the assertions (React 19's scheduler uses MessageChannel,
// which fake timers cannot pump).
vi.mock('dev-workflow-core/live', () => ({
  createLivePortfolio: vi.fn(),
}));

import { createLivePortfolio } from 'dev-workflow-core/live';
import { useStore, type Store } from '../src/hooks/useStore.js';

const mockCreateLivePortfolio = vi.mocked(createLivePortfolio);

function project(name: string): Project {
  return { name, path: `/repos/${name}`, features: [] };
}

let latestStore: Store | null = null;

function Harness({ scanDirs, watchConfig }: { scanDirs: string[]; watchConfig?: boolean }) {
  const store = useStore(scanDirs, { watchConfig });
  latestStore = store;
  return <Text>{`${store.phase}:${store.projects.length}:${store.revision}`}</Text>;
}

interface FakePortfolio {
  portfolio: LivePortfolio;
  emit: (event: PortfolioEvent) => void;
  setProjects: (next: Project[]) => void;
  refreshSpy: ReturnType<typeof vi.fn>;
  closeSpy: ReturnType<typeof vi.fn>;
}

function makeFakePortfolio(initial: Project[]): FakePortfolio {
  let current = initial;
  const listeners = new Set<PortfolioListener>();
  const closeSpy = vi.fn(() => Promise.resolve());
  const emit = (event: PortfolioEvent) => {
    for (const listener of listeners) listener(event);
  };
  const refreshSpy = vi.fn(async () => {
    emit({ type: 'full_refresh', projects: current, reason: 'manual_refresh' });
    return current;
  });

  const portfolio = {
    getProjects: () => current,
    subscribe: (listener: PortfolioListener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    refresh: refreshSpy,
    close: closeSpy,
  } as unknown as LivePortfolio;

  return {
    portfolio,
    emit,
    setProjects: (next: Project[]) => {
      current = next;
    },
    refreshSpy,
    closeSpy,
  };
}

describe('useStore live refresh', () => {
  let fake: FakePortfolio;

  beforeEach(() => {
    latestStore = null;
    fake = makeFakePortfolio([project('alpha')]);
    mockCreateLivePortfolio.mockReset();
    mockCreateLivePortfolio.mockResolvedValue(fake.portfolio);
  });

  it('creates a single LivePortfolio on mount and transitions to ready', async () => {
    const { lastFrame, unmount } = render(<Harness scanDirs={['/x']} watchConfig />);
    await vi.waitFor(() => {
      expect(mockCreateLivePortfolio).toHaveBeenCalledTimes(1);
      expect(mockCreateLivePortfolio).toHaveBeenCalledWith(['/x'], { watchConfig: true });
      expect(lastFrame()).toContain('ready:1:0');
    });
    unmount();
  });

  it('updates projects and bumps revision on each portfolio event', async () => {
    const { lastFrame, unmount } = render(<Harness scanDirs={['/x']} />);
    await vi.waitFor(() => expect(lastFrame()).toContain('ready:1:0'));

    fake.setProjects([project('alpha'), project('beta')]);
    fake.emit({
      type: 'feature_added',
      project: '/repos/beta',
      feature: {
        name: 'f1',
        status: 'active',
        progress: null,
        currentPhase: null,
        lastCheckpoint: null,
        created: null,
        lastUpdated: null,
        nextAction: null,
        branch: null,
        summary: null,
        tags: [],
      },
    });
    await vi.waitFor(() => expect(lastFrame()).toContain('ready:2:1'));

    fake.emit({
      type: 'feature_removed',
      project: '/repos/beta',
      feature: 'f1',
    });
    await vi.waitFor(() => expect(lastFrame()).toContain('ready:2:2'));

    fake.emit({
      type: 'full_refresh',
      projects: [project('alpha')],
      reason: 'config_reload',
    });
    await vi.waitFor(() => expect(lastFrame()).toContain('ready:2:3'));

    unmount();
  });

  it('manual reload() calls portfolio.refresh() and bumps revision', async () => {
    const { lastFrame, unmount } = render(<Harness scanDirs={['/x']} />);
    await vi.waitFor(() => expect(lastFrame()).toContain('ready:1:0'));

    latestStore!.reload();
    await vi.waitFor(() => {
      expect(fake.refreshSpy).toHaveBeenCalledTimes(1);
      expect(lastFrame()).toContain('ready:1:1');
    });
    unmount();
  });

  it('transitions to error phase when initial createLivePortfolio rejects', async () => {
    mockCreateLivePortfolio.mockRejectedValueOnce(new Error('disk boom'));
    const { lastFrame, unmount } = render(<Harness scanDirs={['/x']} />);
    await vi.waitFor(() => {
      expect(lastFrame()).toContain('error:0:0');
      expect(latestStore?.error).toBe('disk boom');
    });
    unmount();
  });

  it('closes the portfolio on unmount, including unmount during async init', async () => {
    let resolveInit!: (p: LivePortfolio) => void;
    mockCreateLivePortfolio.mockImplementationOnce(
      () =>
        new Promise<LivePortfolio>((resolve) => {
          resolveInit = resolve;
        }),
    );

    const { unmount } = render(<Harness scanDirs={['/x']} />);
    await vi.waitFor(() => expect(mockCreateLivePortfolio).toHaveBeenCalledTimes(1));

    // Unmount before createLivePortfolio resolves
    unmount();
    resolveInit(fake.portfolio);

    await vi.waitFor(() => expect(fake.closeSpy).toHaveBeenCalledTimes(1));
  });
});
