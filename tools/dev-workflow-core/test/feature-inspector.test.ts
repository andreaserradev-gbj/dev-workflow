import { describe, it, expect, vi, beforeEach } from 'vitest';
import { basename, resolve } from 'path';

// Wrap fs/promises with spies so we can assert strict single-pass disk I/O
// (at most 1 readdir per featureDir and 1 readFile per markdown file).
const { readFileSpy, readdirSpy } = vi.hoisted(() => ({
  readFileSpy: vi.fn(),
  readdirSpy: vi.fn(),
}));

vi.mock('fs/promises', async () => {
  const actual = await vi.importActual<typeof import('fs/promises')>('fs/promises');
  return {
    ...actual,
    readFile: (...args: Parameters<typeof actual.readFile>) => {
      readFileSpy(...args);
      return actual.readFile(...args);
    },
    readdir: (...args: Parameters<typeof actual.readdir>) => {
      readdirSpy(...args);
      return actual.readdir(...args);
    },
  };
});

import { inspectFeature } from '../src/feature-inspector.js';
import { parseFeature } from '../src/parser.js';
import { buildFeatureDetail } from '../src/feature-detail.js';

const FIXTURES = resolve(__dirname, 'fixtures');
const FIXED_NOW = new Date('2026-03-23T04:00:00Z');

function readCountsByFile(): Map<string, number> {
  const counts = new Map<string, number>();
  for (const call of readFileSpy.mock.calls) {
    const file = basename(String(call[0]));
    counts.set(file, (counts.get(file) ?? 0) + 1);
  }
  return counts;
}

describe('inspectFeature — single-pass disk I/O', () => {
  beforeEach(() => {
    readFileSpy.mockClear();
    readdirSpy.mockClear();
  });

  it('reads each sub-PRD and master plan at most once in parseFeature (ranged 4-sub-PRD fixture)', async () => {
    const dir = resolve(FIXTURES, 'master-range-subprds');
    const feature = await parseFeature(dir, 'master-range-subprds');

    expect(feature.status).toBe('gate');
    expect(feature.progress).toEqual({ done: 2, total: 6, percent: 33 });

    // Single readdir of the feature directory (previously up to 4×!)
    expect(readdirSpy).toHaveBeenCalledTimes(1);

    // Every markdown file in the directory read at most once (previously 3× per sub-PRD!)
    const counts = readCountsByFile();
    expect(counts.get('00-master-plan.md')).toBe(1);
    expect(counts.get('01-alpha.md')).toBe(1);
    expect(counts.get('02-beta.md')).toBe(1);
    expect(counts.get('03-gamma.md')).toBe(1);
    expect(counts.get('04-delta.md')).toBe(1);
    expect(counts.get('session-log.md')).toBeUndefined();
  });

  it('reads master plan, checkpoint, and sub-PRD once each and skips session-log.md by default', async () => {
    const dir = resolve(FIXTURES, 'full-with-sessions');
    const inspection = await inspectFeature(dir, { name: 'full-with-sessions', now: FIXED_NOW });

    expect(inspection.sessionLog).toBeNull();
    expect(readdirSpy).toHaveBeenCalledTimes(1);

    const counts = readCountsByFile();
    expect(counts.get('00-master-plan.md')).toBe(1);
    expect(counts.get('checkpoint.md')).toBe(1);
    expect(counts.get('session-log.md')).toBeUndefined();
  });

  it('reads session-log.md once when includeSessionLog is true and retains rawMasterPlan without double-reading', async () => {
    const dir = resolve(FIXTURES, 'full-with-sessions');
    const inspection = await inspectFeature(dir, {
      name: 'full-with-sessions',
      includeSessionLog: true,
      includeRawMasterPlan: true,
      now: FIXED_NOW,
    });

    expect(inspection.sessionLog).toHaveLength(3);
    expect(typeof inspection.rawMasterPlan).toBe('string');
    expect(inspection.rawMasterPlan).toContain('## Implementation Order');
    expect(readdirSpy).toHaveBeenCalledTimes(1);

    const counts = readCountsByFile();
    expect(counts.get('00-master-plan.md')).toBe(1);
    expect(counts.get('checkpoint.md')).toBe(1);
    expect(counts.get('session-log.md')).toBe(1);
  });

  it('skips checkpoint.md completely when includeCheckpoint is false', async () => {
    const dir = resolve(FIXTURES, 'full-feature');
    const inspection = await inspectFeature(dir, {
      name: 'full-feature',
      includeCheckpoint: false,
      now: FIXED_NOW,
    });

    expect(inspection.checkpoint).toBeNull();
    const counts = readCountsByFile();
    expect(counts.get('00-master-plan.md')).toBe(1);
    expect(counts.get('01-sub-prd-tokens.md')).toBe(1);
    expect(counts.get('checkpoint.md')).toBeUndefined();
  });
});

describe('inspectFeature — canonical model & edge cases', () => {
  it('promotes sub-PRDs to authoritative phases for stub-master and ranged shapes', async () => {
    const stubTable = await inspectFeature(resolve(FIXTURES, 'subprd-gate'), { now: FIXED_NOW });
    expect(stubTable.phases).toHaveLength(3);
    expect(stubTable.phases[0]).toMatchObject({
      number: 1,
      title: 'Cloud Cleanup',
      status: 'complete',
    });
    expect(stubTable.gate).toEqual({
      atGate: true,
      allComplete: false,
      completedPhase: { number: 1, title: 'Cloud Cleanup' },
      nextPhase: { number: 2, title: 'Config Cleanup' },
    });

    const stubHeader = await inspectFeature(resolve(FIXTURES, 'subprd-gate-no-table'), {
      now: FIXED_NOW,
    });
    expect(stubHeader.phases).toHaveLength(2);
    expect(stubHeader.phases[0]).toMatchObject({
      number: 1,
      title: 'Networking Cleanup',
      status: 'complete',
    });
    expect(stubHeader.progress).toEqual({ done: 1, total: 2, percent: 50 });
    expect(stubHeader.gate.atGate).toBe(true);
    expect(stubHeader.gate.allComplete).toBe(false);

    const ranged = await inspectFeature(resolve(FIXTURES, 'master-range-subprds'), {
      now: FIXED_NOW,
    });
    expect(ranged.phases.map((p) => p.number)).toEqual([1, 2, 3, 4]);
    expect(ranged.subPrds.every((s) => s.countsAuthoritative === undefined)).toBe(true);
    expect(ranged.gate).toEqual({
      atGate: true,
      allComplete: false,
      completedPhase: { number: 1, title: 'Alpha' },
      nextPhase: { number: 2, title: 'Beta' },
    });
  });

  it('excludes additive-extension sub-PRDs from countsAuthoritative suppression and sets allComplete: false', async () => {
    const dir = resolve(FIXTURES, 'master-complete-subprd-pending');
    const inspection = await inspectFeature(dir, { now: FIXED_NOW });

    expect(inspection.progress).toEqual({ done: 4, total: 7, percent: 57 });
    expect(inspection.gate.allComplete).toBe(false);
    expect(inspection.gate.atGate).toBe(false);
    expect(inspection.status).not.toBe('complete');
    expect(inspection.currentPhase).toMatchObject({ number: 1, title: 'Extras' });

    // Extension sub-PRD counts ARE live — must NOT carry countsAuthoritative: false
    expect(inspection.subPrds).toHaveLength(1);
    expect(inspection.subPrds[0].countsAuthoritative).toBeUndefined();
    expect(inspection.subPrds[0]).toMatchObject({
      id: '01-sub-prd-extras',
      done: 0,
      total: 3,
      status: 'not-started',
    });
  });

  it('preserves archived status provenance in buildFeatureDetail via ...feature spread', async () => {
    const dir = resolve(FIXTURES, 'full-feature');
    const scanned = await parseFeature(dir, 'full-feature');
    const archivedFeature = { ...scanned, status: 'archived' as const };

    const detail = await buildFeatureDetail(dir, archivedFeature, 'proj');
    expect(detail.status).toBe('archived');
    expect(detail.phases).toHaveLength(3);
  });
});
