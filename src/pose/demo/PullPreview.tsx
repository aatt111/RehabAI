import { useEffect, useRef, useState, type RefObject } from 'react';
import { latPulldown } from '../../config';
import { createPullTracker } from '../../session/pullTracking';
import type { DemoReading } from '../anatomy/SampleView';
import type { Settings } from '../anatomy/geometry';
import { createOverlay } from '../anatomy/overlay';
import { pullDemoFrame, pullDuration, pullSequence } from './pullSequence';
import { PullFigure } from './PullFigure';

export default function PullPreview({ view, report }: {
  view: RefObject<{ settings: Settings; mirror: boolean }>;
  report: (r: DemoReading | null) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [depth, setDepth] = useState(0);
  useEffect(() => {
    const layer = canvas.current!;
    const overlay = createOverlay(layer, undefined, undefined, latPulldown.metric);
    const tracker = createPullTracker(latPulldown.requiredLandmarkIndices);
    let last = performance.now(), elapsed = 0, raf = 0, lastData = -Infinity;
    function tick(now: number) {
      raf = requestAnimationFrame(tick);
      if (now - last < 32) return;
      elapsed += Math.min(80, now - last);
      last = now;
      if (document.hidden) return;
      const f = pullDemoFrame(elapsed);
      const { motion } = tracker.update(f);
      const { settings, mirror } = view.current;
      setDepth(pullSequence(elapsed % pullDuration).depth);
      const visual = overlay.draw(f, f, [], settings, mirror, motion.stage, motion.repCount);
      if (elapsed - lastData >= 85) {
        lastData = elapsed;
        report({ visual: { ...visual, series: visual.series.slice() }, stage: motion.stage, count: motion.repCount });
      }
    }
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [view, report]);
  return <>
    <PullFigure depth={depth}/>
    <canvas ref={canvas} width={480} height={420} aria-label="高位下拉模拟预览" />
  </>;
}
