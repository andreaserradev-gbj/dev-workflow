import { inspectFeature } from 'dev-workflow-core';
import { resolveFeatureDir } from '../resolve.js';
import { parseFlags } from '../index.js';

interface ProgressOutput {
  feature: string;
  overall: { done: number; total: number; percent: number };
  phases: Array<{ number: number; title: string; done: number; total: number; status: string }>;
  subPrds: Array<{
    id: string;
    title: string;
    done: number;
    total: number;
    status: string;
    countsAuthoritative?: boolean;
  }>;
  /** Unrecognized-marker warnings from the master plan and every sub-PRD. Key
   *  omitted when empty so healthy features' payloads keep their shape. */
  warnings?: string[];
}

export async function progressSummary(args: string[]): Promise<number> {
  const { flags } = parseFlags(args);
  const json = flags.json === true;

  const featureDir = resolveFeatureDir(flags);
  if (!featureDir) {
    console.error('Could not resolve feature directory. Use --dir <path> or --feature <name>.');
    return 1;
  }

  const featureName = (flags.feature as string | undefined) ?? featureDir.split('/').pop()!;
  const inspection = await inspectFeature(featureDir, {
    name: featureName,
    includeCheckpoint: false,
  });

  if (!inspection.masterPlan) {
    console.error(`No master plan found in ${featureDir}`);
    return 1;
  }

  const overall = inspection.progress ?? { done: 0, total: 0, percent: 0 };
  const warnings = inspection.warnings ?? [];

  const output: ProgressOutput = {
    feature: featureName,
    overall,
    phases: inspection.phases.map((p) => ({
      number: p.number,
      title: p.title,
      done: p.done,
      total: p.total,
      status: p.status,
    })),
    subPrds: inspection.subPrds.map((s) => ({
      id: s.id,
      title: s.title,
      done: s.done,
      total: s.total,
      status: s.status,
      ...(s.countsAuthoritative === false ? { countsAuthoritative: false } : {}),
    })),
    ...(warnings.length > 0 ? { warnings } : {}),
  };

  if (json) {
    console.log(JSON.stringify(output, null, 2));
  } else {
    console.log(`Feature: ${featureName}`);
    console.log(`Overall: ${overall.done}/${overall.total} (${overall.percent}%)`);
    console.log();
    if (output.phases.length > 0) {
      console.log('Phases:');
      for (const p of output.phases) {
        const mark =
          p.status === 'complete' ? '[done]' : p.status === 'in-progress' ? '[active]' : '[pending]';
        console.log(`  ${p.number}. ${p.title} ${mark} (${p.done}/${p.total})`);
      }
    }
    if (output.subPrds.length > 0) {
      console.log();
      console.log('Sub-PRDs:');
      for (const s of output.subPrds) {
        const mark =
          s.status === 'complete' ? '[done]' : s.status === 'in-progress' ? '[active]' : '[pending]';
        const countSuffix = s.countsAuthoritative === false ? '' : ` (${s.done}/${s.total})`;
        console.log(`  ${s.id}: ${s.title} ${mark}${countSuffix}`);
      }
    }
    // stderr, not stdout: the counts above are routinely piped into other
    // tools, and a warning line in that stream would corrupt the parse.
    if (warnings.length > 0) {
      console.error();
      console.error('Warnings:');
      for (const w of warnings) {
        console.error(`  ${w}`);
      }
    }
  }

  return 0;
}
