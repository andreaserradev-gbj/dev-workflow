import { describe, it, expect, vi, beforeEach, afterEach, beforeAll, afterAll } from 'vitest';
import { resolve } from 'path';
import { buildFeatureDetail, parseFeature } from 'dev-workflow-core';
import { progressSummary } from '../src/commands/progress-summary.js';
import { gateCheck } from '../src/commands/gate-check.js';

const FIXTURES = resolve(__dirname, '../../dev-workflow-core/test/fixtures');

function captureOutput() {
  const lines: string[] = [];
  const errorLines: string[] = [];
  const origLog = console.log;
  const origErr = console.error;
  console.log = (...args: unknown[]) => lines.push(args.map(String).join(' '));
  console.error = (...args: unknown[]) => errorLines.push(args.map(String).join(' '));
  return {
    lines,
    errorLines,
    restore() {
      console.log = origLog;
      console.error = origErr;
    },
  };
}

async function runCliJson(
  cmd: (args: string[]) => Promise<number>,
  fixtureName: string,
): Promise<Record<string, unknown>> {
  const output = captureOutput();
  try {
    const code = await cmd(['--dir', resolve(FIXTURES, fixtureName), '--json']);
    expect(code).toBe(0);
    return JSON.parse(output.lines.join('\n')) as Record<string, unknown>;
  } finally {
    output.restore();
  }
}

describe('cross-surface parity (parseFeature vs buildFeatureDetail vs progress-summary vs gate-check)', () => {
  beforeAll(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-03-23T04:00:00Z'));
  });

  afterAll(() => {
    vi.useRealTimers();
  });

  let restoreGuard: (() => void) | null = null;
  beforeEach(() => {
    restoreGuard = null;
  });
  afterEach(() => {
    restoreGuard?.();
  });

  const parityFixtures = [
    'master-range-subprds',
    'master-hybrid-redundant',
    'master-complete-subprd-pending',
    'subprd-gate',
    'subprd-gate-no-table',
    'subprd-unknown-glyph',
    'master-hybrid-unknown-glyph',
  ] as const;

  for (const fixtureName of parityFixtures) {
    it(`agrees across all 4 surfaces on ${fixtureName}`, async () => {
      const dir = resolve(FIXTURES, fixtureName);
      const feature = await parseFeature(dir, fixtureName);
      const detail = await buildFeatureDetail(dir, feature, 'proj');
      const progressJson = await runCliJson(progressSummary, fixtureName);
      const gateJson = await runCliJson(gateCheck, fixtureName);

      // Progress parity: parseFeature === buildFeatureDetail === progress-summary
      expect(detail.progress).toEqual(feature.progress);
      expect(progressJson.overall).toEqual(feature.progress);

      // Phase list parity: buildFeatureDetail === progress-summary
      expect(progressJson.phases).toEqual(detail.phases);

      // Sub-PRD metadata & countsAuthoritative parity: buildFeatureDetail === progress-summary
      expect(progressJson.subPrds).toEqual(
        detail.subPrds.map((s) => ({
          id: s.id,
          title: s.title,
          done: s.done,
          total: s.total,
          status: s.status,
          ...(s.countsAuthoritative === false ? { countsAuthoritative: false } : {}),
        })),
      );

      // Warnings parity: parseFeature === buildFeatureDetail === progress-summary === gate-check
      expect(detail.warnings).toEqual(feature.warnings);
      expect(progressJson.warnings).toEqual(feature.warnings);
      expect(gateJson.warnings).toEqual(feature.warnings);

      // Gate & completion parity: parseFeature.status vs gate-check.atGate / allComplete
      expect(gateJson.atGate).toBe(feature.status === 'gate');
      expect(gateJson.allComplete).toBe(feature.status === 'complete');
    });
  }

  it('fixes confirmed CLI drift bugs explicitly on ranged, additive-extension, redundant-hybrid, and sub-PRD warning fixtures', async () => {
    // 1. Ranged sub-PRDs: gate-check now detects gate across the 4 bare sub-PRDs
    const rangedGate = await runCliJson(gateCheck, 'master-range-subprds');
    expect(rangedGate.atGate).toBe(true);
    expect(rangedGate.completedPhase).toEqual({ number: 1, title: 'Alpha' });
    expect(rangedGate.nextPhase).toEqual({ number: 2, title: 'Beta' });
    expect(rangedGate.allComplete).toBe(false);

    // 2. Additive-extension: progress-summary includes extension steps (4/7) and omits countsAuthoritative: false;
    //    gate-check reports allComplete: false
    const extProgress = await runCliJson(progressSummary, 'master-complete-subprd-pending');
    const extGate = await runCliJson(gateCheck, 'master-complete-subprd-pending');
    expect(extProgress.overall).toEqual({ done: 4, total: 7, percent: 57 });
    expect(
      (extProgress.subPrds as Array<{ countsAuthoritative?: boolean }>)[0].countsAuthoritative,
    ).toBeUndefined();
    expect(extGate.allComplete).toBe(false);
    expect(extGate.atGate).toBe(false);

    // 3. Redundant-hybrid: progress-summary now suppresses dead sub-PRD counts via countsAuthoritative: false
    const hybridProgress = await runCliJson(progressSummary, 'master-hybrid-redundant');
    const hybridSubPrds = hybridProgress.subPrds as Array<{
      id: string;
      status: string;
      countsAuthoritative?: boolean;
    }>;
    expect(hybridSubPrds.every((s) => s.countsAuthoritative === false)).toBe(true);
    expect(hybridSubPrds[0].status).toBe('complete');

    // 4. Sub-PRD warnings: gate-check now surfaces sub-PRD unknown-glyph warnings
    const subWarnGate = await runCliJson(gateCheck, 'subprd-unknown-glyph');
    expect(subWarnGate.warnings).toHaveLength(1);
    expect((subWarnGate.warnings as string[])[0]).toContain('01-sub-prd-foundation.md');
  });
});
