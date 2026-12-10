import { readdir, readFile } from 'fs/promises';
import { basename, resolve } from 'path';
import type { Feature, FeatureStatus, Phase, Progress, SessionLogEntry, SubPrd } from './types.js';
import {
  capWarnings,
  determineFeatureStatus,
  isSubPrdFile,
  parseCheckpoint,
  parseMasterPlanContent,
  parseSessionLog,
  parseSubPrd,
  subPrdToPhase,
  type CheckpointResult,
  type MasterPlanResult,
  type SubPrdResult,
} from './parser.js';

export interface FeatureGateState {
  atGate: boolean;
  allComplete: boolean;
  completedPhase: { number: number; title: string } | null;
  nextPhase: { number: number; title: string } | null;
}

export interface InspectFeatureOptions {
  /** Display name for the feature (defaults to basename of `featureDir`). */
  name?: string;
  /** Read and parse `session-log.md` (default: false — zero reads unless requested). */
  includeSessionLog?: boolean;
  /** Retain raw `00-master-plan.md` contents on the result (default: false). */
  includeRawMasterPlan?: boolean;
  /** Read and parse `checkpoint.md` (default: true). */
  includeCheckpoint?: boolean;
  /** Wall-clock override for status staleness determination (defaults to `new Date()`). */
  now?: Date;
}

export interface FeatureInspection {
  feature: Feature;
  masterPlan: MasterPlanResult | null;
  checkpoint: CheckpointResult | null;
  phases: Phase[];
  subPrds: SubPrd[];
  progress: Progress | null;
  gate: FeatureGateState;
  currentPhase: Feature['currentPhase'];
  status: FeatureStatus;
  /** Capped unrecognized-marker warnings from master plan and sub-PRDs. Omitted when empty. */
  warnings?: string[];
  /** Parsed session-log entries when `includeSessionLog` is true (null when absent/empty or not requested). */
  sessionLog: SessionLogEntry[] | null;
  /** Raw `00-master-plan.md` text when `includeRawMasterPlan` is true (null when absent). */
  rawMasterPlan?: string | null;
}

/**
 * Single-pass inspection of a `.dev/<feature>` (or `.dev-archive/<feature>`)
 * directory.
 *
 * Disk I/O contract:
 *   - At most ONE `readdir(featureDir)`
 *   - At most ONE `readFile` of `00-master-plan.md` (optionally retaining raw text)
 *   - At most ONE `readFile` of `checkpoint.md` (skipped when `includeCheckpoint: false`)
 *   - At most ONE `readFile` per `NN-*.md` sub-PRD
 *   - ZERO `session-log.md` reads unless `includeSessionLog: true`
 *
 * Computes one canonical phase list, `subPrds` (with `countsAuthoritative`
 * suppression for redundant-hybrid shapes, excluding additive-extension
 * sub-PRDs), `progress`, `gate`, `currentPhase`, `status`, and `capWarnings(20)`
 * so `parseFeature`, `buildFeatureDetail`, `progress-summary`, `gate-check`,
 * and `resume-context` agree by construction.
 */
export async function inspectFeature(
  featureDir: string,
  options: InspectFeatureOptions = {},
): Promise<FeatureInspection> {
  const name = options.name ?? basename(featureDir);
  const includeCheckpoint = options.includeCheckpoint ?? true;
  const includeSessionLog = options.includeSessionLog ?? false;
  const includeRawMasterPlan = options.includeRawMasterPlan ?? false;
  const now = options.now ?? new Date();

  let entries: string[] = [];
  let dirReadable = true;
  try {
    entries = await readdir(featureDir);
  } catch {
    dirReadable = false;
  }

  const isEmpty =
    !dirReadable || entries.length === 0 || (entries.length === 1 && entries[0] === '.gitkeep');
  const entrySet = new Set(entries);
  const subPrdFiles = dirReadable ? entries.filter(isSubPrdFile).sort() : [];

  // Read each present file at most once in parallel.
  const masterPlanPromise: Promise<{
    parsed: MasterPlanResult | null;
    raw: string | null;
  }> = entrySet.has('00-master-plan.md')
    ? readFile(resolve(featureDir, '00-master-plan.md'), 'utf-8')
        .then((raw) => ({
          parsed: parseMasterPlanContent(raw, '00-master-plan.md'),
          raw,
        }))
        .catch(() => ({ parsed: null, raw: null }))
    : Promise.resolve({ parsed: null, raw: null });

  const checkpointPromise: Promise<CheckpointResult | null> =
    includeCheckpoint && entrySet.has('checkpoint.md')
      ? parseCheckpoint(resolve(featureDir, 'checkpoint.md'))
      : Promise.resolve(null);

  const sessionLogPromise: Promise<SessionLogEntry[]> =
    includeSessionLog && entrySet.has('session-log.md')
      ? parseSessionLog(resolve(featureDir, 'session-log.md'))
      : Promise.resolve([]);

  const subPrdsPromise: Promise<SubPrdResult[]> = Promise.all(
    subPrdFiles.map((file) => parseSubPrd(resolve(featureDir, file))),
  ).then((results) => results.filter((r): r is SubPrdResult => r !== null));

  const [{ parsed: masterPlan, raw: rawMaster }, checkpoint, sessionLogEntries, subPrdResults] =
    await Promise.all([masterPlanPromise, checkpointPromise, sessionLogPromise, subPrdsPromise]);

  // 1. Canonical phase list.
  //    Master plan's `### Phase N:` headers are the default, unless sibling
  //    sub-PRDs enumerate more phases (collapsed range headers or stub master) —
  //    in which case the sub-PRDs are the authoritative phase list.
  const planPhases = masterPlan?.phases ?? [];
  const subPrdPhases = masterPlan ? subPrdResults.map(subPrdToPhase) : [];
  const subPrdsAuthoritative = masterPlan !== null && subPrdPhases.length > planPhases.length;
  const phases = subPrdsAuthoritative ? subPrdPhases : planPhases;

  // 2. Additive-extension & redundant-hybrid classification.
  //    - Additive-extension: master plan owns inline steps that are ALL complete
  //      and a sibling sub-PRD adds extension steps afterwards. Its sub-PRD
  //      counts ARE live (excluded from `countsAuthoritative: false`).
  //    - Redundant-hybrid: master plan owns the phases + inline steps (still in
  //      progress) while sub-PRDs redundantly carry stale step tables. Flag
  //      those sub-PRD counts non-authoritative and defer status to header.
  const subPrdDone = subPrdResults.reduce((sum, r) => sum + r.done, 0);
  const subPrdTotal = subPrdResults.reduce((sum, r) => sum + r.total, 0);
  const masterStepsComplete =
    masterPlan !== null &&
    masterPlan.progress.total > 0 &&
    masterPlan.progress.done === masterPlan.progress.total;
  const additiveExtension = !subPrdsAuthoritative && masterStepsComplete && subPrdTotal > 0;
  const redundantHybrid =
    !subPrdsAuthoritative && !additiveExtension && (masterPlan?.progress.total ?? 0) > 0;

  const subPrds: SubPrd[] = subPrdResults.map((r) => {
    const suppress = redundantHybrid && r.total > 0;
    return {
      id: r.id,
      title: r.title,
      done: r.done,
      total: r.total,
      status: suppress ? (r.headerStatus ?? r.status) : r.status,
      steps: r.steps,
      ...(suppress ? { countsAuthoritative: false } : {}),
    };
  });

  // 3. Canonical progress resolution.
  let progress: Progress | null = masterPlan?.progress ?? null;
  if (masterPlan) {
    if (subPrdsAuthoritative) {
      if (subPrdTotal > 0) {
        progress = {
          done: subPrdDone,
          total: subPrdTotal,
          percent: Math.round((subPrdDone / subPrdTotal) * 100),
        };
      } else if (masterPlan.progress.total === 0 && phases.length > 0) {
        // Sub-PRDs carry header-only status (no step tables) → phase-level progress.
        const done = phases.filter((p) => p.status === 'complete').length;
        const total = phases.length;
        progress = { done, total, percent: Math.round((done / total) * 100) };
      }
    } else if (masterPlan.progress.total === 0) {
      if (subPrdTotal > 0) {
        progress = {
          done: subPrdDone,
          total: subPrdTotal,
          percent: Math.round((subPrdDone / subPrdTotal) * 100),
        };
      } else if (masterPlan.phases.length > 0) {
        const done = masterPlan.phases.filter((p) => p.status === 'complete').length;
        const total = masterPlan.phases.length;
        progress = { done, total, percent: Math.round((done / total) * 100) };
      }
    } else if (additiveExtension) {
      const done = masterPlan.progress.done + subPrdDone;
      const total = masterPlan.progress.total + subPrdTotal;
      progress = { done, total, percent: Math.round((done / total) * 100) };
    }
  }

  // 4. Canonical gate & completion state.
  //    In additive-extension shapes with pending sub-PRD steps, `progress.done < progress.total`
  //    guarantees `allComplete: false` across every surface.
  const allComplete =
    masterPlan !== null &&
    progress !== null &&
    progress.total > 0 &&
    progress.done === progress.total &&
    (phases.length === 0 || phases.every((p) => p.status === 'complete'));

  const hasCompleted = phases.some((p) => p.status === 'complete');
  const hasNotStarted = phases.some((p) => p.status === 'not-started');
  const hasInProgress = phases.some((p) => p.status === 'in-progress');
  const atGate = !allComplete && hasCompleted && hasNotStarted && !hasInProgress;

  let completedPhase: FeatureGateState['completedPhase'] = null;
  let nextPhase: FeatureGateState['nextPhase'] = null;
  if (atGate) {
    const completedPhases = phases.filter((p) => p.status === 'complete');
    const last = completedPhases[completedPhases.length - 1];
    completedPhase = { number: last.number, title: last.title };

    const next = phases.find((p) => p.status === 'not-started');
    if (next) {
      nextPhase = { number: next.number, title: next.title };
    }
  }

  const gate: FeatureGateState = {
    atGate,
    allComplete,
    completedPhase,
    nextPhase,
  };

  // 5. Canonical status.
  const status = determineFeatureStatus({
    hasMasterPlan: masterPlan !== null,
    allComplete,
    checkpointDate: checkpoint?.checkpointed ?? null,
    lastUpdated: masterPlan?.lastUpdated ?? null,
    now,
    isEmpty: isEmpty && masterPlan === null && checkpoint === null,
    atGate,
    progressDone: progress?.done,
  });

  // 6. Canonical current phase (with additive-extension fallback).
  let currentPhase: Feature['currentPhase'] = null;
  if (masterPlan) {
    const active =
      phases.find((p) => p.status === 'in-progress') ??
      phases.find((p) => p.status === 'not-started');
    if (active) {
      currentPhase = {
        number: active.number,
        total: phases.length,
        title: active.title,
      };
    } else if (!allComplete) {
      const subActive =
        subPrdPhases.find((p) => p.status === 'in-progress') ??
        subPrdPhases.find((p) => p.status === 'not-started');
      if (subActive) {
        currentPhase = {
          number: subActive.number,
          total: subPrdPhases.length,
          title: subActive.title,
        };
      }
    }
  }

  // 7. Canonical warnings (master plan first, then sub-PRDs in filename order, capped at 20).
  const warnings = capWarnings([
    ...(masterPlan?.warnings ?? []),
    ...subPrdResults.flatMap((r) => r.warnings ?? []),
  ]);

  const feature: Feature = {
    name,
    status,
    progress,
    currentPhase,
    lastCheckpoint: checkpoint?.checkpointed ?? null,
    created: masterPlan?.created ?? null,
    lastUpdated: masterPlan?.lastUpdated ?? null,
    nextAction: checkpoint?.nextAction ?? null,
    branch: checkpoint?.branch ?? null,
    summary: masterPlan?.summary ?? null,
    tags: masterPlan ? mergeTags(masterPlan.tags, masterPlan.keywordTags) : [],
    ...(warnings.length > 0 ? { warnings } : {}),
  };

  return {
    feature,
    masterPlan,
    checkpoint,
    phases,
    subPrds,
    progress,
    gate,
    currentPhase,
    status,
    ...(warnings.length > 0 ? { warnings } : {}),
    sessionLog: includeSessionLog && sessionLogEntries.length > 0 ? sessionLogEntries : null,
    ...(includeRawMasterPlan ? { rawMasterPlan: rawMaster } : {}),
  };
}

/** Union of two tag lists, preserving order with the first list authoritative,
 *  deduped case-insensitively (first occurrence's casing wins). */
function mergeTags(primary: string[], secondary: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const tag of [...primary, ...secondary]) {
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(tag);
  }
  return out;
}
