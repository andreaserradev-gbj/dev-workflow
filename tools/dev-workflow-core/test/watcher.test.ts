import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, mkdir, writeFile, rm, unlink } from 'fs/promises';
import { join, resolve } from 'path';
import { homedir, tmpdir } from 'os';
import {
  createWatcher,
  watchConfig,
  type ConfigWatcher,
  type Watcher,
  type WatcherCallbacks,
} from '../src/watcher.js';

const MASTER_PLAN = `# test - Master Plan

**Status**: In Progress
**Created**: 2026-03-01
**Last Updated**: 2026-03-20

---

## Executive Summary

A test feature for watcher tests.

---

## Implementation Order

### Phase 1: Setup
**Goal**: Initial setup.

1. ✅ First step
2. ⬜ Second step

⏸️ **GATE**: Phase complete. Continue or \`/dev-checkpoint\`.
`;

const CHECKPOINT = `---
branch: feature/test
last_commit: abc123
uncommitted_changes: false
checkpointed: 2026-03-20T10:00:00Z
---

<next_action>Do the next thing</next_action>
`;

let tempDir: string;
let watcher: Watcher | null;
let callbacks: WatcherCallbacks;
let featureUpdated: Array<{ projectPath: string; featureName: string }>;
let featureAdded: Array<{ projectPath: string; featureName: string }>;
let featureRemoved: Array<{ projectPath: string; featureName: string }>;

beforeEach(async () => {
  tempDir = await mkdtemp(join(tmpdir(), 'watcher-test-'));
  featureUpdated = [];
  featureAdded = [];
  featureRemoved = [];

  callbacks = {
    onFeatureUpdated: (projectPath, featureName, _archived) => {
      featureUpdated.push({ projectPath, featureName });
    },
    onFeatureAdded: (projectPath, featureName, _archived) => {
      featureAdded.push({ projectPath, featureName });
    },
    onFeatureRemoved: (projectPath, featureName) => {
      featureRemoved.push({ projectPath, featureName });
    },
  };

  watcher = null;
});

afterEach(async () => {
  if (watcher) {
    await watcher.close();
    watcher = null;
  }
  await rm(tempDir, { recursive: true, force: true });
});

// Helper to wait for debounced events
function waitForEvents(ms = 500): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe('createWatcher', () => {
  it('fires onFeatureUpdated when a .md file changes', async () => {
    // Set up initial structure
    const projectDir = join(tempDir, 'project-a');
    const featureDir = join(projectDir, '.dev', 'my-feature');
    await mkdir(featureDir, { recursive: true });
    await writeFile(join(featureDir, '00-master-plan.md'), MASTER_PLAN);

    watcher = await createWatcher([tempDir], callbacks);
    await waitForEvents(300);

    // Clear any initial events from watcher startup
    featureUpdated.length = 0;
    featureAdded.length = 0;
    featureRemoved.length = 0;

    // Modify the file
    await writeFile(join(featureDir, '00-master-plan.md'), MASTER_PLAN + '\n<!-- updated -->');
    await waitForEvents(500);

    expect(featureUpdated.length).toBeGreaterThanOrEqual(1);
    expect(featureUpdated[0].projectPath).toBe(projectDir);
    expect(featureUpdated[0].featureName).toBe('my-feature');
  });

  it('fires onFeatureUpdated when checkpoint.md changes', async () => {
    const projectDir = join(tempDir, 'project-b');
    const featureDir = join(projectDir, '.dev', 'feature-x');
    await mkdir(featureDir, { recursive: true });
    await writeFile(join(featureDir, 'checkpoint.md'), CHECKPOINT);

    watcher = await createWatcher([tempDir], callbacks);
    await waitForEvents(300);
    featureUpdated.length = 0;

    await writeFile(join(featureDir, 'checkpoint.md'), CHECKPOINT + '\n<!-- updated -->');
    await waitForEvents(500);

    expect(featureUpdated.length).toBeGreaterThanOrEqual(1);
    expect(featureUpdated[0].featureName).toBe('feature-x');
  });

  it('fires onFeatureAdded when a new feature directory appears with a .md file', async () => {
    const projectDir = join(tempDir, 'project-c');
    await mkdir(join(projectDir, '.dev'), { recursive: true });

    watcher = await createWatcher([tempDir], callbacks);
    await waitForEvents(300);
    featureAdded.length = 0;

    // Create a new feature directory with a master plan
    const newFeatureDir = join(projectDir, '.dev', 'new-feature');
    await mkdir(newFeatureDir, { recursive: true });
    await writeFile(join(newFeatureDir, '00-master-plan.md'), MASTER_PLAN);
    await waitForEvents(500);

    expect(featureAdded.length).toBeGreaterThanOrEqual(1);
    expect(featureAdded[0].projectPath).toBe(projectDir);
    expect(featureAdded[0].featureName).toBe('new-feature');
  });

  it('fires onFeatureRemoved when a feature .md file is deleted', async () => {
    const projectDir = join(tempDir, 'project-d');
    const featureDir = join(projectDir, '.dev', 'doomed-feature');
    await mkdir(featureDir, { recursive: true });
    await writeFile(join(featureDir, '00-master-plan.md'), MASTER_PLAN);

    watcher = await createWatcher([tempDir], callbacks);
    await waitForEvents(300);
    featureRemoved.length = 0;

    // Delete the master plan file
    await unlink(join(featureDir, '00-master-plan.md'));
    await waitForEvents(500);

    expect(featureRemoved.length).toBeGreaterThanOrEqual(1);
    expect(featureRemoved[0].featureName).toBe('doomed-feature');
  });

  it('debounces rapid writes into a single event', async () => {
    const projectDir = join(tempDir, 'project-e');
    const featureDir = join(projectDir, '.dev', 'rapid-feature');
    await mkdir(featureDir, { recursive: true });
    await writeFile(join(featureDir, '00-master-plan.md'), MASTER_PLAN);

    watcher = await createWatcher([tempDir], callbacks, { debounceMs: 200 });
    await waitForEvents(300);
    featureUpdated.length = 0;

    // Rapid writes within debounce window
    await writeFile(join(featureDir, '00-master-plan.md'), MASTER_PLAN + '\n<!-- 1 -->');
    await writeFile(join(featureDir, '00-master-plan.md'), MASTER_PLAN + '\n<!-- 2 -->');
    await writeFile(join(featureDir, '00-master-plan.md'), MASTER_PLAN + '\n<!-- 3 -->');
    await waitForEvents(500);

    // Should have debounced to 1 event (or at most 2 if timing is borderline)
    expect(featureUpdated.length).toBeLessThanOrEqual(2);
    expect(featureUpdated.length).toBeGreaterThanOrEqual(1);
  });

  it('ignores changes outside .dev/ directories', async () => {
    const projectDir = join(tempDir, 'project-f');
    await mkdir(join(projectDir, '.dev', 'some-feature'), { recursive: true });
    await writeFile(join(projectDir, '.dev', 'some-feature', '00-master-plan.md'), MASTER_PLAN);

    watcher = await createWatcher([tempDir], callbacks);
    await waitForEvents(300);
    featureUpdated.length = 0;

    // Write a file outside .dev/
    await writeFile(join(projectDir, 'README.md'), '# readme');
    await waitForEvents(500);

    expect(featureUpdated).toHaveLength(0);
  });

  it('ignores node_modules directories', async () => {
    const nmDir = join(tempDir, 'node_modules', 'pkg', '.dev', 'hidden');
    await mkdir(nmDir, { recursive: true });
    await writeFile(join(nmDir, '00-master-plan.md'), MASTER_PLAN);

    watcher = await createWatcher([tempDir], callbacks);
    await waitForEvents(300);
    featureUpdated.length = 0;

    await writeFile(join(nmDir, '00-master-plan.md'), MASTER_PLAN + '\n<!-- change -->');
    await waitForEvents(500);

    expect(featureUpdated).toHaveLength(0);
  });

  it('watches multiple scan directories', async () => {
    const dir1 = join(tempDir, 'workspace-1');
    const dir2 = join(tempDir, 'workspace-2');
    const feat1 = join(dir1, 'proj1', '.dev', 'f1');
    const feat2 = join(dir2, 'proj2', '.dev', 'f2');
    await mkdir(feat1, { recursive: true });
    await mkdir(feat2, { recursive: true });
    await writeFile(join(feat1, '00-master-plan.md'), MASTER_PLAN);
    await writeFile(join(feat2, '00-master-plan.md'), MASTER_PLAN);

    watcher = await createWatcher([dir1, dir2], callbacks);
    await waitForEvents(300);
    featureUpdated.length = 0;

    await writeFile(join(feat1, '00-master-plan.md'), MASTER_PLAN + '\n<!-- a -->');
    await writeFile(join(feat2, '00-master-plan.md'), MASTER_PLAN + '\n<!-- b -->');
    await waitForEvents(500);

    const names = featureUpdated.map((e) => e.featureName).sort();
    expect(names).toContain('f1');
    expect(names).toContain('f2');
  });

  it('removes stale projects during rescan when .dev directory is deleted', async () => {
    const projectDir = join(tempDir, 'project-stale');
    const featureDir = join(projectDir, '.dev', 'stale-feature');
    await mkdir(featureDir, { recursive: true });
    await writeFile(join(featureDir, '00-master-plan.md'), MASTER_PLAN);

    // Use a short rescan interval so the test doesn't take too long
    watcher = await createWatcher([tempDir], callbacks, { rescanIntervalMs: 500 });
    await waitForEvents(300);
    featureRemoved.length = 0;

    // Remove the entire project directory
    await rm(projectDir, { recursive: true, force: true });

    // Wait for the rescan to detect the removal
    await waitForEvents(1000);

    expect(featureRemoved.length).toBeGreaterThanOrEqual(1);
    expect(featureRemoved[0].projectPath).toBe(projectDir);
    expect(featureRemoved[0].featureName).toBe('stale-feature');
  });

  it('ignores .md files placed directly in .dev/ (not in a feature subdirectory)', async () => {
    const projectDir = join(tempDir, 'project-loose');
    const devDir = join(projectDir, '.dev');
    // Create a feature subdir so the .dev dir gets watched
    await mkdir(join(devDir, 'real-feature'), { recursive: true });
    await writeFile(join(devDir, 'real-feature', '00-master-plan.md'), MASTER_PLAN);

    watcher = await createWatcher([tempDir], callbacks);
    await waitForEvents(300);
    featureAdded.length = 0;
    featureUpdated.length = 0;

    // Drop a loose .md file directly in .dev/
    await writeFile(join(devDir, 'status-report-2026-03-23.md'), '# Status Report\nAll good.');
    await waitForEvents(500);

    // Should NOT create a phantom feature from the loose file
    const phantomAdd = featureAdded.find((e) => e.featureName === 'status-report-2026-03-23.md');
    const phantomUpdate = featureUpdated.find((e) => e.featureName === 'status-report-2026-03-23.md');
    expect(phantomAdd).toBeUndefined();
    expect(phantomUpdate).toBeUndefined();
  });

  it('watches .dev-archive directories and passes archived flag', async () => {
    const projectDir = join(tempDir, 'project-archive');
    const archiveDir = join(projectDir, '.dev-archive', 'old-feature');
    await mkdir(archiveDir, { recursive: true });
    await writeFile(join(archiveDir, '00-master-plan.md'), MASTER_PLAN);

    let archivedFlag: boolean | undefined;
    const archiveCallbacks: WatcherCallbacks = {
      onFeatureUpdated: (_p, _f, archived) => {
        archivedFlag = archived;
        featureUpdated.push({ projectPath: _p, featureName: _f });
      },
      onFeatureAdded: (_p, _f, archived) => {
        archivedFlag = archived;
        featureAdded.push({ projectPath: _p, featureName: _f });
      },
      onFeatureRemoved: (_p, _f) => {
        featureRemoved.push({ projectPath: _p, featureName: _f });
      },
    };

    watcher = await createWatcher([tempDir], archiveCallbacks);
    await waitForEvents(300);
    featureUpdated.length = 0;
    featureAdded.length = 0;
    archivedFlag = undefined;

    // Modify the archived feature
    await writeFile(join(archiveDir, '00-master-plan.md'), MASTER_PLAN + '\n<!-- archived update -->');
    await waitForEvents(500);

    expect(featureUpdated.length).toBeGreaterThanOrEqual(1);
    expect(featureUpdated[0].featureName).toBe('old-feature');
    expect(archivedFlag).toBe(true);
  });

  it('close() stops watching', async () => {
    const projectDir = join(tempDir, 'project-g');
    const featureDir = join(projectDir, '.dev', 'closeable');
    await mkdir(featureDir, { recursive: true });
    await writeFile(join(featureDir, '00-master-plan.md'), MASTER_PLAN);

    watcher = await createWatcher([tempDir], callbacks);
    await waitForEvents(300);
    featureUpdated.length = 0;

    await watcher.close();
    watcher = null;

    await writeFile(join(featureDir, '00-master-plan.md'), MASTER_PLAN + '\n<!-- after close -->');
    await waitForEvents(500);

    expect(featureUpdated).toHaveLength(0);
  });

  it('regression: seeds startup .dev-archive features with archived flag so edits fire updated, not added', async () => {
    const projectDir = join(tempDir, 'project-archive-seed');
    const archiveDir = join(projectDir, '.dev-archive', 'seeded-archived');
    await mkdir(archiveDir, { recursive: true });
    await writeFile(join(archiveDir, '00-master-plan.md'), MASTER_PLAN);

    const addedFlags: boolean[] = [];
    const updatedFlags: boolean[] = [];
    watcher = await createWatcher([tempDir], {
      onFeatureAdded: (_p, _f, archived) => {
        addedFlags.push(archived);
        featureAdded.push({ projectPath: _p, featureName: _f });
      },
      onFeatureUpdated: (_p, _f, archived) => {
        updatedFlags.push(archived);
        featureUpdated.push({ projectPath: _p, featureName: _f });
      },
      onFeatureRemoved: (_p, _f) => {
        featureRemoved.push({ projectPath: _p, featureName: _f });
      },
    });
    await waitForEvents(300);
    featureAdded.length = 0;
    featureUpdated.length = 0;
    addedFlags.length = 0;
    updatedFlags.length = 0;

    // Adding a second .md file to an already-seeded archived feature must fire
    // onFeatureUpdated (knownFeatures already contains the archived key), NOT onFeatureAdded.
    await writeFile(join(archiveDir, 'checkpoint.md'), CHECKPOINT);
    await waitForEvents(500);

    expect(featureAdded).toHaveLength(0);
    expect(featureUpdated.length).toBeGreaterThanOrEqual(1);
    expect(updatedFlags[0]).toBe(true);
  });

  it('regression: rescan cleanup removes stale .dev-archive dir without removing active .dev features', async () => {
    const projectDir = join(tempDir, 'project-mixed-rescan');
    const activeDir = join(projectDir, '.dev', 'active-feat');
    const archiveDir = join(projectDir, '.dev-archive', 'archived-feat');
    await mkdir(activeDir, { recursive: true });
    await mkdir(archiveDir, { recursive: true });
    await writeFile(join(activeDir, '00-master-plan.md'), MASTER_PLAN);
    await writeFile(join(archiveDir, '00-master-plan.md'), MASTER_PLAN);

    watcher = await createWatcher([tempDir], callbacks, { rescanIntervalMs: 300 });
    await waitForEvents(300);
    featureRemoved.length = 0;

    // Delete only .dev-archive
    await rm(join(projectDir, '.dev-archive'), { recursive: true, force: true });
    await waitForEvents(800);

    const removedNames = featureRemoved.map((e) => e.featureName);
    expect(removedNames).toContain('archived-feat');
    expect(removedNames).not.toContain('active-feat');
  });

  it('regression: ignores nested .dev directories inside .dev-archive when discovering active .dev dirs', async () => {
    const projectDir = join(tempDir, 'project-nested-archive');
    const nestedDev = join(projectDir, '.dev-archive', 'backup', '.dev', 'inner-feat');
    await mkdir(nestedDev, { recursive: true });
    await writeFile(join(nestedDev, '00-master-plan.md'), MASTER_PLAN);

    const updatedEvents: Array<{ projectPath: string; featureName: string; archived: boolean }> =
      [];
    watcher = await createWatcher([tempDir], {
      onFeatureAdded: (p, f, a) => updatedEvents.push({ projectPath: p, featureName: f, archived: a }),
      onFeatureUpdated: (p, f, a) =>
        updatedEvents.push({ projectPath: p, featureName: f, archived: a }),
      onFeatureRemoved: () => {},
    });
    await waitForEvents(300);
    updatedEvents.length = 0;

    await writeFile(join(nestedDev, '00-master-plan.md'), MASTER_PLAN + '\n<!-- edit -->');
    await waitForEvents(500);

    // Every event must attribute to the outer .dev-archive (archived: true), never an active inner .dev
    for (const ev of updatedEvents) {
      expect(ev.archived).toBe(true);
      expect(ev.projectPath).toBe(projectDir);
    }
  });
});

describe('watchConfig', () => {
  let xdgDir: string;
  let origXdg: string | undefined;
  let configWatcher: ConfigWatcher | null;

  beforeEach(async () => {
    origXdg = process.env.XDG_CONFIG_HOME;
    xdgDir = await mkdtemp(join(tmpdir(), 'watch-config-xdg-'));
    process.env.XDG_CONFIG_HOME = xdgDir;
    configWatcher = null;
  });

  afterEach(async () => {
    if (configWatcher) {
      await configWatcher.close();
      configWatcher = null;
    }
    if (origXdg === undefined) delete process.env.XDG_CONFIG_HOME;
    else process.env.XDG_CONFIG_HOME = origXdg;
    await rm(xdgDir, { recursive: true, force: true });
  });

  async function writeXdgConfig(content: string): Promise<string> {
    const dir = join(xdgDir, 'dev-dashboard');
    await mkdir(dir, { recursive: true });
    const file = join(dir, 'config.json');
    await writeFile(file, content, 'utf-8');
    return file;
  }

  it('resolves default configPath lazily from XDG_CONFIG_HOME and normalizes scanDirs before expandHome', async () => {
    await writeXdgConfig(JSON.stringify({ scanDirs: ['/initial'] }));

    const received: string[][] = [];
    // Omit configPath so watchConfig must resolve getConfigPath() lazily from XDG_CONFIG_HOME.
    configWatcher = watchConfig({}, ['/initial'], (dirs) => received.push(dirs));
    await waitForEvents(300);

    await writeXdgConfig(
      JSON.stringify({
        scanDirs: ['  ~/projects  ', '~/projects', 42, '', '/extra'],
      }),
    );
    await waitForEvents(1000);

    expect(received).toHaveLength(1);
    expect(received[0]).toEqual([resolve(homedir(), 'projects'), resolve('/extra')]);
  });

  it('debounces rapid config writes into a single callback', async () => {
    const file = await writeXdgConfig(JSON.stringify({ scanDirs: ['/start'] }));

    const received: string[][] = [];
    configWatcher = watchConfig({}, ['/start'], (dirs) => received.push(dirs), file);
    await waitForEvents(300);

    await writeFile(file, JSON.stringify({ scanDirs: ['/one'] }), 'utf-8');
    await writeFile(file, JSON.stringify({ scanDirs: ['/two'] }), 'utf-8');
    await writeFile(file, JSON.stringify({ scanDirs: ['/three'] }), 'utf-8');
    await waitForEvents(1000);

    expect(received).toHaveLength(1);
    expect(received[0]).toEqual([resolve('/three')]);
  });

  it('honors --scan CLI override precedence and ignores config file edits', async () => {
    const file = await writeXdgConfig(JSON.stringify({ scanDirs: ['/from-file'] }));

    const received: string[][] = [];
    configWatcher = watchConfig(
      { scan: ['/cli-wins'] },
      ['/cli-wins'],
      (dirs) => received.push(dirs),
      file,
    );
    await waitForEvents(300);

    await writeFile(file, JSON.stringify({ scanDirs: ['/edited-file'] }), 'utf-8');
    await waitForEvents(1000);

    expect(received).toHaveLength(0);
  });

  it('ignores invalid JSON writes without invoking callback', async () => {
    const file = await writeXdgConfig(JSON.stringify({ scanDirs: ['/valid'] }));

    const received: string[][] = [];
    configWatcher = watchConfig({}, ['/valid'], (dirs) => received.push(dirs), file);
    await waitForEvents(300);

    await writeFile(file, '{ not json', 'utf-8');
    await waitForEvents(1000);

    expect(received).toHaveLength(0);
  });
});
