import { describe, it, expect, vi, beforeEach, afterEach, beforeAll, afterAll } from 'vitest';
import { resolve } from 'path';
import { featureShow } from '../src/commands/feature-show.js';
import { progressSummary } from '../src/commands/progress-summary.js';
import { gateCheck } from '../src/commands/gate-check.js';

const FIXTURES = resolve(__dirname, '../../dev-workflow-core/test/fixtures');

const EXPECTED_GATE_CONTRACT =
  'GATE: deliver the recap first — impact, key choices (each with its fork), evidence (file:line + test names), gaps — then write the checkpoint via checkpoint-write (decision trail included), then continue to the next phase: auto-continue in whole-feature runs, ask-and-wait in step-level runs. External actions (push, PR, merge) stay with the user.';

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

describe('golden --json characterization (pre-refactor safety net)', () => {
  let output: ReturnType<typeof captureOutput>;

  beforeAll(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-03-23T04:00:00Z'));
  });

  afterAll(() => {
    vi.useRealTimers();
  });

  beforeEach(() => {
    output = captureOutput();
  });

  afterEach(() => {
    output.restore();
  });

  describe('feature-show --json', () => {
    it('locks full-feature payload shape and omits warnings', async () => {
      const code = await featureShow(['--dir', resolve(FIXTURES, 'full-feature'), '--json']);
      expect(code).toBe(0);
      expect(output.errorLines).toEqual([]);

      const json = JSON.parse(output.lines.join('\n'));
      expect('warnings' in json).toBe(false);
      expect(Object.keys(json).sort()).toEqual([
        'branch',
        'created',
        'currentPhase',
        'lastCheckpoint',
        'lastUpdated',
        'name',
        'nextAction',
        'progress',
        'status',
        'summary',
        'tags',
      ]);
      expect(json).toMatchObject({
        name: 'full-feature',
        status: 'active',
        progress: { done: 8, total: 13, percent: 62 },
        currentPhase: { number: 2, total: 3, title: 'Token Management' },
        branch: 'feature/auth-system',
        summary:
          'Multi-provider authentication with OAuth2 and JWT token management for the API server.',
      });
      expect(Array.isArray(json.tags)).toBe(true);
    });

    it('locks gate-feature payload shape and omits warnings', async () => {
      const code = await featureShow(['--dir', resolve(FIXTURES, 'gate-feature'), '--json']);
      expect(code).toBe(0);

      const json = JSON.parse(output.lines.join('\n'));
      expect('warnings' in json).toBe(false);
      expect(json).toMatchObject({
        name: 'gate-feature',
        status: 'gate',
        progress: { done: 3, total: 6, percent: 50 },
        currentPhase: { number: 2, total: 2, title: 'Push Notifications' },
      });
    });

    it('locks shortcode-emoji complete payload shape and omits warnings', async () => {
      const code = await featureShow(['--dir', resolve(FIXTURES, 'shortcode-emoji'), '--json']);
      expect(code).toBe(0);

      const json = JSON.parse(output.lines.join('\n'));
      expect('warnings' in json).toBe(false);
      expect(json).toMatchObject({
        name: 'shortcode-emoji',
        status: 'complete',
        progress: { done: 3, total: 3, percent: 100 },
        currentPhase: null,
      });
    });

    it('locks checkpoint-only and empty-dev payload shapes and omits warnings', async () => {
      const code1 = await featureShow(['--dir', resolve(FIXTURES, 'checkpoint-only'), '--json']);
      expect(code1).toBe(0);
      const cpJson = JSON.parse(output.lines.join('\n'));
      expect('warnings' in cpJson).toBe(false);
      expect(cpJson).toMatchObject({
        name: 'checkpoint-only',
        status: 'checkpoint-only',
        progress: null,
        currentPhase: null,
        branch: 'feature/data-migration',
      });

      output.lines.length = 0;
      const code2 = await featureShow(['--dir', resolve(FIXTURES, 'empty-dev'), '--json']);
      expect(code2).toBe(0);
      const emptyJson = JSON.parse(output.lines.join('\n'));
      expect('warnings' in emptyJson).toBe(false);
      expect(emptyJson).toEqual({
        name: 'empty-dev',
        status: 'empty',
        progress: null,
        currentPhase: null,
        lastCheckpoint: null,
        created: null,
        lastUpdated: null,
        nextAction: null,
        branch: null,
        summary: null,
        tags: [],
      });
    });

    it('includes warnings key on master-unknown-glyph', async () => {
      const code = await featureShow([
        '--dir',
        resolve(FIXTURES, 'master-unknown-glyph'),
        '--json',
      ]);
      expect(code).toBe(0);

      const json = JSON.parse(output.lines.join('\n'));
      expect(Array.isArray(json.warnings)).toBe(true);
      expect(json.warnings.length).toBeGreaterThan(0);
    });
  });

  describe('progress-summary --json', () => {
    it('locks full-feature top-level keys, overall, phases, and sub-PRD core fields', async () => {
      const code = await progressSummary(['--dir', resolve(FIXTURES, 'full-feature'), '--json']);
      expect(code).toBe(0);

      const json = JSON.parse(output.lines.join('\n'));
      expect('warnings' in json).toBe(false);
      expect(Object.keys(json).sort()).toEqual(['feature', 'overall', 'phases', 'subPrds']);
      expect(json.feature).toBe('full-feature');
      expect(json.overall).toEqual({ done: 8, total: 13, percent: 62 });
      expect(json.phases).toEqual([
        { number: 1, title: 'Provider Setup', done: 5, total: 5, status: 'complete' },
        { number: 2, title: 'Token Management', done: 3, total: 5, status: 'in-progress' },
        { number: 3, title: 'Middleware', done: 0, total: 3, status: 'not-started' },
      ]);
      expect(json.subPrds).toHaveLength(1);
      expect(json.subPrds[0]).toMatchObject({
        id: '01-sub-prd-tokens',
        title: 'Token Management',
        done: 3,
        total: 5,
        status: 'in-progress',
      });
    });

    it('locks gate-feature exact JSON payload', async () => {
      const code = await progressSummary(['--dir', resolve(FIXTURES, 'gate-feature'), '--json']);
      expect(code).toBe(0);

      const json = JSON.parse(output.lines.join('\n'));
      expect('warnings' in json).toBe(false);
      expect(json).toEqual({
        feature: 'gate-feature',
        overall: { done: 3, total: 6, percent: 50 },
        phases: [
          { number: 1, title: 'Email Channel', done: 3, total: 3, status: 'complete' },
          { number: 2, title: 'Push Notifications', done: 0, total: 3, status: 'not-started' },
        ],
        subPrds: [],
      });
    });

    it('locks shortcode-emoji exact JSON payload', async () => {
      const code = await progressSummary([
        '--dir',
        resolve(FIXTURES, 'shortcode-emoji'),
        '--json',
      ]);
      expect(code).toBe(0);

      const json = JSON.parse(output.lines.join('\n'));
      expect('warnings' in json).toBe(false);
      expect(json).toEqual({
        feature: 'shortcode-emoji',
        overall: { done: 3, total: 3, percent: 100 },
        phases: [
          {
            number: 1,
            title: 'Remove readBy reset and add regression test',
            done: 3,
            total: 3,
            status: 'complete',
          },
        ],
        subPrds: [],
      });
    });

    it('locks status-field phase-level fallback exact JSON payload', async () => {
      const code = await progressSummary(['--dir', resolve(FIXTURES, 'status-field'), '--json']);
      expect(code).toBe(0);

      const json = JSON.parse(output.lines.join('\n'));
      expect('warnings' in json).toBe(false);
      expect(json.overall).toEqual({ done: 2, total: 3, percent: 67 });
      expect(json.phases).toHaveLength(3);
      expect(json.subPrds).toEqual([]);
    });

    it('locks subprd-gate exact JSON payload', async () => {
      const code = await progressSummary(['--dir', resolve(FIXTURES, 'subprd-gate'), '--json']);
      expect(code).toBe(0);

      const json = JSON.parse(output.lines.join('\n'));
      expect('warnings' in json).toBe(false);
      expect(json).toEqual({
        feature: 'subprd-gate',
        overall: { done: 3, total: 8, percent: 38 },
        phases: [
          { number: 1, title: 'Cloud Cleanup', done: 3, total: 3, status: 'complete' },
          { number: 2, title: 'Config Cleanup', done: 0, total: 2, status: 'not-started' },
          { number: 3, title: 'Code Removal', done: 0, total: 3, status: 'not-started' },
        ],
        subPrds: [
          {
            id: '01-sub-prd-cloud-cleanup',
            title: 'Cloud Cleanup',
            done: 3,
            total: 3,
            status: 'complete',
          },
          {
            id: '02-sub-prd-config-cleanup',
            title: 'Config Cleanup',
            done: 0,
            total: 2,
            status: 'not-started',
          },
          {
            id: '03-sub-prd-code-removal',
            title: 'Code Removal',
            done: 0,
            total: 3,
            status: 'not-started',
          },
        ],
      });
    });

    it('includes warnings key on master-unknown-glyph', async () => {
      const code = await progressSummary([
        '--dir',
        resolve(FIXTURES, 'master-unknown-glyph'),
        '--json',
      ]);
      expect(code).toBe(0);

      const json = JSON.parse(output.lines.join('\n'));
      expect(Object.keys(json).sort()).toEqual([
        'feature',
        'overall',
        'phases',
        'subPrds',
        'warnings',
      ]);
      expect(json.warnings.length).toBeGreaterThan(0);
    });
  });

  describe('gate-check --json', () => {
    it('locks gate-feature exact JSON payload (gateContract present, warnings omitted)', async () => {
      const code = await gateCheck(['--dir', resolve(FIXTURES, 'gate-feature'), '--json']);
      expect(code).toBe(0);

      const json = JSON.parse(output.lines.join('\n'));
      expect('warnings' in json).toBe(false);
      expect(json).toEqual({
        feature: 'gate-feature',
        atGate: true,
        completedPhase: { number: 1, title: 'Email Channel' },
        nextPhase: { number: 2, title: 'Push Notifications' },
        allComplete: false,
        gateContract: EXPECTED_GATE_CONTRACT,
      });
    });

    it('locks full-feature exact JSON payload (both warnings and gateContract omitted)', async () => {
      const code = await gateCheck(['--dir', resolve(FIXTURES, 'full-feature'), '--json']);
      expect(code).toBe(0);

      const json = JSON.parse(output.lines.join('\n'));
      expect('warnings' in json).toBe(false);
      expect('gateContract' in json).toBe(false);
      expect(json).toEqual({
        feature: 'full-feature',
        atGate: false,
        completedPhase: null,
        nextPhase: null,
        allComplete: false,
      });
    });

    it('locks shortcode-emoji exact JSON payload (allComplete true, warnings & gateContract omitted)', async () => {
      const code = await gateCheck(['--dir', resolve(FIXTURES, 'shortcode-emoji'), '--json']);
      expect(code).toBe(0);

      const json = JSON.parse(output.lines.join('\n'));
      expect('warnings' in json).toBe(false);
      expect('gateContract' in json).toBe(false);
      expect(json).toEqual({
        feature: 'shortcode-emoji',
        atGate: false,
        completedPhase: null,
        nextPhase: null,
        allComplete: true,
      });
    });

    it('locks subprd-gate exact JSON payload', async () => {
      const code = await gateCheck(['--dir', resolve(FIXTURES, 'subprd-gate'), '--json']);
      expect(code).toBe(0);

      const json = JSON.parse(output.lines.join('\n'));
      expect('warnings' in json).toBe(false);
      expect(json).toEqual({
        feature: 'subprd-gate',
        atGate: true,
        completedPhase: { number: 1, title: 'Cloud Cleanup' },
        nextPhase: { number: 2, title: 'Config Cleanup' },
        allComplete: false,
        gateContract: EXPECTED_GATE_CONTRACT,
      });
    });

    it('locks subprd-gate-no-table exact JSON payload', async () => {
      const code = await gateCheck([
        '--dir',
        resolve(FIXTURES, 'subprd-gate-no-table'),
        '--json',
      ]);
      expect(code).toBe(0);

      const json = JSON.parse(output.lines.join('\n'));
      expect('warnings' in json).toBe(false);
      expect(json).toEqual({
        feature: 'subprd-gate-no-table',
        atGate: true,
        completedPhase: { number: 1, title: 'Networking Cleanup' },
        nextPhase: { number: 2, title: 'Storage Cleanup' },
        allComplete: false,
        gateContract: EXPECTED_GATE_CONTRACT,
      });
    });

    it('includes warnings and omits gateContract on master-unknown-glyph', async () => {
      const code = await gateCheck([
        '--dir',
        resolve(FIXTURES, 'master-unknown-glyph'),
        '--json',
      ]);
      expect(code).toBe(0);

      const json = JSON.parse(output.lines.join('\n'));
      expect('gateContract' in json).toBe(false);
      expect(Array.isArray(json.warnings)).toBe(true);
      expect(json.warnings.length).toBeGreaterThan(0);
    });
  });
});
