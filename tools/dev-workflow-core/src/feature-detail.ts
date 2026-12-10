import type { Feature, FeatureDetail } from './types.js';
import { inspectFeature } from './feature-inspector.js';

/**
 * Assemble the expanded detail view for a single feature: its checkpoint fields,
 * master-plan phases, sub-PRDs, and session log. Shared by the dashboard API and
 * the TUI detail pane so the assembly lives in exactly one place.
 *
 * Delegates file I/O and canonical phase/sub-PRD/warning assembly to
 * `inspectFeature` while preserving `...feature` provenance (notably
 * `status: 'archived'` from `.dev-archive/`).
 */
export async function buildFeatureDetail(
  featureDir: string,
  feature: Feature,
  projectName: string,
): Promise<FeatureDetail> {
  const inspection = await inspectFeature(featureDir, {
    name: feature.name,
    includeSessionLog: true,
  });

  return {
    ...feature,
    project: projectName,
    checkpoint: inspection.checkpoint
      ? {
          nextAction: inspection.checkpoint.nextAction,
          decisions: inspection.checkpoint.decisions,
          blockers: inspection.checkpoint.blockers,
          notes: inspection.checkpoint.notes,
        }
      : null,
    phases: inspection.phases,
    subPrds: inspection.subPrds,
    sessionLog: inspection.sessionLog,
    ...(inspection.warnings ? { warnings: inspection.warnings } : {}),
  };
}
