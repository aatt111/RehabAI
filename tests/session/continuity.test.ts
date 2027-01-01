import { expect, it } from 'vitest';
import { bilateralRaise, latPulldown } from '../../src/config';
import { createPullTracker } from '../../src/session/pullTracking';
import { createPracticeTracker } from '../../src/session/raiseTracking';
import { pullDemoFrame } from '../../src/pose/demo/pullSequence';
import { createViewpointCheck } from '../../src/reliability/viewpoint';
import { pose, sequence } from './raises';

for (const pull of [true, false]) {
  const exercise = pull ? latPulldown : bilateralRaise;
  for (const loss of [0, 1, 15]) {
    it(exercise.id + ' synthetic 20 fps, missing frames ' + loss, () => {
      const tracker = (pull ? createPullTracker : createPracticeTracker)(exercise.requiredLandmarkIndices);
      const frames = pull ? Array.from({length:121}, (_,i) => pullDemoFrame(i*50)) : sequence('normal',20);
      const index = pull ? 56 : 38;
      const result = frames.map((f,i) => tracker.update(i >= index && i < index+loss ? {...f, landmarks:[]} : f));
      expect(result[index-1].motion.stage).toBe('holding');
      if (loss) {
        expect(result[index].motion.valid).toBe(false);
        expect(result[index].motion.stage).toBe('holding');
        expect(result[index].motion.repCount).toBe(0);
      }
      if (loss === 1) expect(result.some(s => s.recovered && s.motion.stage === 'holding')).toBe(true);
      if (loss === 15) expect(result.some(s => s.cancelled)).toBe(true);
      expect(result.at(-1)?.motion.repCount).toBe(loss === 15 ? 0 : 1);
    });
  }
}

it('compares projected shoulders to the individual start and allows recalibration', () => {
  const check = createViewpointCheck();
  expect(check(pose(0, 10), true)).toBe(false);
  const tilted = pose(100, 45);
  tilted.landmarks[11].y += .15;
  expect(check(tilted, false)).toBe(true);
  expect(check(tilted, true)).toBe(false);
});
