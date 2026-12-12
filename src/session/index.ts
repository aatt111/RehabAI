import type { MotionAnalyzer, MotionResult, PoseFrame, ReliabilityEvaluator } from '../types';

/** D owns orchestration: reliability must run before motion analysis. */
export function evaluateFrame<Result extends MotionResult>(
  frame: PoseFrame | null,
  evaluator: ReliabilityEvaluator,
  analyzer: { update(...args: Parameters<MotionAnalyzer['update']>): Result },
) {
  const reliability = evaluator.evaluate(frame);
  const motion = analyzer.update(frame, reliability);
  return { reliability, motion };
}
