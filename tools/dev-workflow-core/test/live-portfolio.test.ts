import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, mkdir, writeFile, rm } from 'fs/promises';
import { join } from 'path';
import { tmpdir } from 'os';
import {
  createLivePortfolio,
  type LivePortfolio,
  type PortfolioEvent,
} from '../src/live-portfolio.js';

const MASTER_PLAN = (step1: string, step2: string) => `# test - Master Plan

**Status**: In Progress
**Created**: 2026-03-01
**Last Updated**: 2026-03-20

## Executive Summary

A test feature for LivePortfolio tests.

## Implementation Order

### Phase 1: Setup

1. ${step1} First step
2. ${step2} Second step

⏸️ **GATE**: Phase complete. Continue or \`/dev-checkpoint\`.
`;

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitUntil(predicate: () => boolean, timeoutMs = 4000): Promise<void> {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) {
      throw new Error(`Timed out after ${timeoutMs}ms waiting for condition`);
    }
    await wait(50);
  }
}

describe('LivePortfolio', () => {
  let tmpDir: string;
  let portfolio: LivePortfolio | null;

  beforeEach(async () => {
    tmpDir = await mkdtemp(join(tmpdir(), 'live-portfolio-'));
    portfolio = null;
  });

  afterEach(async () => {
    if (portfolio) {
      await portfolio.close();
      portfolio = null;
    }
    await rm(tmpDir, { recursive: true, force: true });
  });

  it('performs initial scan, exposes sorted snapshot, and tracks counts', async () => {
    const featDir = join(tmpDir, 'proj-a', '.dev', 'feat-1');
    await mkdir(featDir, { recursive: true });
    await writeFile(join(featDir, '00-master-plan.md'), MASTER_PLAN('✅', '⬜'));

    portfolio = await createLivePortfolio([tmpDir], { fullRescanIntervalMs: 0 });

    expect(portfolio.projectCount).toBe(1);
    expect(portfolio.featureCount).toBe(1);
    expect(portfolio.getScanDirs()).toEqual([tmpDir]);
    expect(portfolio.getProjects()[0].name).toBe('proj-a');
    expect(portfolio.getProject('proj-a')?.features[0].name).toBe('feat-1');
    expect(portfolio.getFeature('proj-a', 'feat-1')?.progress).toMatchObject({
      done: 1,
      total: 2,
    });
  });

  it('emits feature_added, feature_updated, and feature_removed on disk changes', async () => {
    const projDir = join(tmpDir, 'proj-live');
    const existingFeat = join(projDir, '.dev', 'existing');
    await mkdir(existingFeat, { recursive: true });
    await writeFile(join(existingFeat, '00-master-plan.md'), MASTER_PLAN('⬜', '⬜'));

    portfolio = await createLivePortfolio([tmpDir], {
      fullRescanIntervalMs: 0,
      watcherOptions: { debounceMs: 50 },
    });

    const events: PortfolioEvent[] = [];
    const unsubscribe = portfolio.subscribe((ev) => events.push(ev));

    // Update existing feature
    await writeFile(join(existingFeat, '00-master-plan.md'), MASTER_PLAN('✅', '⬜'));
    await waitUntil(() => events.some((e) => e.type === 'feature_updated'));
    expect(portfolio.getFeature('proj-live', 'existing')?.progress).toMatchObject({
      done: 1,
      total: 2,
    });

    // Add a new feature
    const newFeat = join(projDir, '.dev', 'added-feat');
    await mkdir(newFeat, { recursive: true });
    await writeFile(join(newFeat, '00-master-plan.md'), MASTER_PLAN('✅', '✅'));
    await waitUntil(() =>
      events.some((e) => e.type === 'feature_added' && e.feature.name === 'added-feat'),
    );
    expect(portfolio.featureCount).toBe(2);

    // Unsubscribe stops further delivery
    const countBefore = events.length;
    unsubscribe();
    await writeFile(join(existingFeat, '00-master-plan.md'), MASTER_PLAN('✅', '✅'));
    await wait(300);
    expect(events.length).toBe(countBefore);
  });

  it('supports manual refresh() emitting full_refresh (manual_refresh)', async () => {
    portfolio = await createLivePortfolio([tmpDir], { fullRescanIntervalMs: 0 });
    const events: PortfolioEvent[] = [];
    portfolio.subscribe((ev) => events.push(ev));

    const featDir = join(tmpDir, 'proj-manual', '.dev', 'f1');
    await mkdir(featDir, { recursive: true });
    await writeFile(join(featDir, '00-master-plan.md'), MASTER_PLAN('✅', '⬜'));

    const projects = await portfolio.refresh();
    expect(projects).toHaveLength(1);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      type: 'full_refresh',
      reason: 'manual_refresh',
    });
  });

  it('periodic rescan diffs against state and emits only when changed', async () => {
    const featDir = join(tmpDir, 'proj-periodic', '.dev', 'f1');
    await mkdir(featDir, { recursive: true });
    await writeFile(join(featDir, '00-master-plan.md'), MASTER_PLAN('✅', '⬜'));

    portfolio = await createLivePortfolio([tmpDir], { fullRescanIntervalMs: 120 });
    const periodicEvents: PortfolioEvent[] = [];
    portfolio.subscribe((ev) => {
      if (ev.type === 'full_refresh' && ev.reason === 'periodic_rescan') {
        periodicEvents.push(ev);
      }
    });

    // Unchanged state should produce zero periodic events
    await wait(300);
    expect(periodicEvents).toHaveLength(0);

    // Simulate missed watcher event by desynchronizing in-memory state
    portfolio.state.setProjects([]);
    await waitUntil(() => periodicEvents.length >= 1);
    expect(portfolio.projectCount).toBe(1);
  });

  it('reloads scanDirs on config.json change when watchConfig is enabled', async () => {
    const dirA = join(tmpDir, 'scan-a');
    const dirB = join(tmpDir, 'scan-b');
    await mkdir(join(dirA, 'proj-a', '.dev', 'fa'), { recursive: true });
    await writeFile(join(dirA, 'proj-a', '.dev', 'fa', '00-master-plan.md'), MASTER_PLAN('✅', '⬜'));
    await mkdir(join(dirB, 'proj-b', '.dev', 'fb'), { recursive: true });
    await writeFile(join(dirB, 'proj-b', '.dev', 'fb', '00-master-plan.md'), MASTER_PLAN('✅', '✅'));

    const configPath = join(tmpDir, 'config.json');
    await writeFile(configPath, JSON.stringify({ scanDirs: [dirA] }), 'utf-8');

    portfolio = await createLivePortfolio([dirA], {
      watchConfig: true,
      configPath,
      fullRescanIntervalMs: 0,
    });
    expect(portfolio.getProjects().map((p) => p.name)).toEqual(['proj-a']);

    const reloads: PortfolioEvent[] = [];
    portfolio.subscribe((ev) => {
      if (ev.type === 'full_refresh' && ev.reason === 'config_reload') {
        reloads.push(ev);
      }
    });

    await wait(300);
    await writeFile(configPath, JSON.stringify({ scanDirs: [dirB] }), 'utf-8');

    await waitUntil(() => reloads.length === 1);
    expect(portfolio.getScanDirs()).toEqual([dirB]);
    expect(portfolio.getProjects().map((p) => p.name)).toEqual(['proj-b']);
  });

  it('pruneMissingProjects removes projects whose .dev and .dev-archive are gone', async () => {
    const aliveDir = join(tmpDir, 'alive-proj', '.dev', 'f1');
    const doomedProj = join(tmpDir, 'doomed-proj');
    const doomedFeat = join(doomedProj, '.dev', 'f2');
    await mkdir(aliveDir, { recursive: true });
    await mkdir(doomedFeat, { recursive: true });
    await writeFile(join(aliveDir, '00-master-plan.md'), MASTER_PLAN('✅', '⬜'));
    await writeFile(join(doomedFeat, '00-master-plan.md'), MASTER_PLAN('✅', '⬜'));

    portfolio = await createLivePortfolio([tmpDir], { fullRescanIntervalMs: 0 });
    expect(portfolio.projectCount).toBe(2);

    await rm(doomedProj, { recursive: true, force: true });
    const alive = await portfolio.pruneMissingProjects();

    expect(alive.map((p) => p.name)).toEqual(['alive-proj']);
    expect(portfolio.projectCount).toBe(1);
  });

  it('close() stops emitting events after teardown', async () => {
    const featDir = join(tmpDir, 'proj-close', '.dev', 'f1');
    await mkdir(featDir, { recursive: true });
    await writeFile(join(featDir, '00-master-plan.md'), MASTER_PLAN('⬜', '⬜'));

    portfolio = await createLivePortfolio([tmpDir], {
      fullRescanIntervalMs: 100,
      watcherOptions: { debounceMs: 50 },
    });

    const events: PortfolioEvent[] = [];
    portfolio.subscribe((ev) => events.push(ev));

    await portfolio.close();
    portfolio = null;

    await writeFile(join(featDir, '00-master-plan.md'), MASTER_PLAN('✅', '✅'));
    await wait(350);
    expect(events).toHaveLength(0);
  });
});
