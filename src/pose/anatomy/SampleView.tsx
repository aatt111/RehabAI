import { useEffect, useState, useRef, type RefObject } from 'react';
import type { MotionStage, PoseFrame } from '../../types';
import clip from './neutral.mp4?url';
import tracks from '../demo/tracks.json';
import { neutralMatte } from './matte';
import { createOverlay } from './overlay';
import { indices, type LiveMetrics, type Settings } from './geometry';

export type DemoReading = { visual: LiveMetrics; stage: MotionStage; count: number };
// Blender projections stay entirely outside the detector, tracker and storage.
export default function SampleView({
  view,
  report,
}: {
  view: RefObject<{ settings: Settings; mirror: boolean }>;
  report: (r: DemoReading | null) => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    const canvas = ref.current!,
      c = canvas.getContext('2d');
    if (!c) return;
    const v = document.createElement('video');
    v.muted = true;
    v.loop = true;
    v.playsInline = true;
    v.src = clip;
    const layer = document.createElement('canvas');
    const w = canvas.width,
      h = canvas.height;
    const clipper = neutralMatte();
    let overlay = createOverlay(layer, clipper.matte),
      raf = 0,
      last = -1,
      disposed = false;
    function frame() {
      if (disposed) return;
      raf = requestAnimationFrame(frame);
      if (v.readyState < 2 || v.seeking) return;
      const n = Math.min(tracks.front.length - 1, Math.floor(v.currentTime * 30));
      if (n < last) overlay = createOverlay(layer, clipper.matte);
      if (n === last) return;
      last = n;
      const landmarks: PoseFrame['landmarks'] = [];
      indices.forEach((id, j) => {
        const [x, y] = tracks.front[n][j];
        landmarks[id] = { x: x / w, y: (y - 32) / h, z: 0, visibility: 1 };
      });
      const f = { imageWidth: w, imageHeight: h, timestampMs: (n * 1000) / 30, landmarks };
      const stage =
        n < 24 ? 'ready' : n < 80 ? 'raising' : n < 115 ? 'holding' : n < 202 ? 'returning' : 'ready';
      const count = Number(n >= 202),
        { settings, mirror } = view.current;
      if (settings.muscles || settings.deep) clipper.update(f.timestampMs, v);
      const visual = overlay.draw(f, f, [], settings, mirror, stage, count, canvas.parentElement);
      c!.drawImage(v, 0, 0, w, h);
      c!.drawImage(layer, 0, 0);
      if (n % 3 === 0 || n === 80 || n === 115 || n === 202)
        report({ visual: { ...visual, series: visual.series.slice() }, stage, count });
    }
    function stop() {
      v.pause();
      cancelAnimationFrame(raf);
    }
    function play() {
      if (document.hidden) {
        stop();
        return;
      }
      void v
        .play()
        .then(() => {
          if (!disposed) {
            cancelAnimationFrame(raf);
            frame();
          }
        })
        .catch(() => {
          if (!disposed) {
            report(null);
            setError(true);
          }
        });
    }
    document.addEventListener('visibilitychange', play);
    play();
    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', play);
      stop();
      v.removeAttribute('src');
      v.load();
      clipper.dispose();
      layer.width = 0;
    };
  }, [view, report]);
  if (error) return <div className="practice-cover">素材播放失败，请退出预览后重试</div>;
  return <canvas width={1080} height={840} ref={ref} aria-label="V6.1 模拟骨骼投影预览" />;
}
