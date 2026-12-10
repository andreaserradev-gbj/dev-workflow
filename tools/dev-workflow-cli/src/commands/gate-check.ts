import { inspectFeature } from 'dev-workflow-core';
import { resolveFeatureDir } from '../resolve.js';
import { parseFlags } from '../index.js';

interface GateOutput {
  feature: string;
  atGate: boolean;
  completedPhase: { number: number; title: string } | null;
  nextPhase: { number: number; title: string } | null;
  allComplete: boolean;
  warnings?: string[]; // parse-only rows; omitted entirely when nothing to report
  gateContract?: string;
}

// Skills read gate state and act on it; the contract rides along so the
// expected gate sequence is stated at the moment of stopping, not recalled.
// The string stays shared and consumer-agnostic: whole-feature runs
// (dev-orchestrator) auto-continue after the checkpoint; step-level runs
// (dev-resume) stop and ask. The calling skill's contract picks which.
const GATE_CONTRACT =
  'GATE: deliver the recap first — impact, key choices (each with its fork), evidence (file:line + test names), gaps — then write the checkpoint via checkpoint-write (decision trail included), then continue to the next phase: auto-continue in whole-feature runs, ask-and-wait in step-level runs. External actions (push, PR, merge) stay with the user.';

export async function gateCheck(args: string[]): Promise<number> {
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

  const { atGate, completedPhase, nextPhase, allComplete } = inspection.gate;

  const output: GateOutput = {
    feature: featureName,
    atGate,
    completedPhase,
    nextPhase,
    allComplete,
  };
  if (inspection.warnings && inspection.warnings.length > 0) {
    output.warnings = inspection.warnings;
  }
  if (atGate) {
    output.gateContract = GATE_CONTRACT;
  }

  if (json) {
    console.log(JSON.stringify(output, null, 2));
  } else {
    console.log(`Feature: ${featureName}`);
    if (output.warnings) {
      output.warnings.forEach((w) => console.log(`WARNING: ${w}`));
    }
    if (allComplete) {
      console.log('All phases complete.');
    } else if (atGate) {
      console.log(`AT GATE: Phase ${completedPhase!.number} (${completedPhase!.title}) complete.`);
      console.log(`Next: Phase ${nextPhase!.number} (${nextPhase!.title})`);
      console.log(GATE_CONTRACT);
    } else {
      console.log('Not at a gate.');
      const active =
        inspection.phases.find((p) => p.status === 'in-progress') ?? inspection.currentPhase;
      if (active) {
        console.log(`In progress: Phase ${active.number} (${active.title})`);
      }
    }
  }

  return 0;
}
