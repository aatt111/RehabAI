import type { PoseDetector, PoseFrame } from '../types';

interface Events {
  frame(frame: PoseFrame, cost: number, presented?: number): boolean;
  interrupted(reason: string): void;
  restored(): void;
  failed(reason: string): void;
}

// One owner for scheduling. The session owns the track and final detector disposal.
export function startFrameLoop(video: HTMLVideoElement, detector: PoseDetector, events: Events) {
  let closed = false,
    rebuilding = false,
    stalled = false;
  let cancel: (() => void) | undefined;
  let lastFrame = performance.now(),
    lastMediaTime: number | undefined;
  let lastDecoded = 0;
  let attempts = 0,
    retryAt = 0,
    healthySince = 0,
    malformedSince = 0;
  let retriedWeak = false,
    fallback = false,
    lastPlay = 0,
    ticket = 0;

  function schedule() {
    if (closed || rebuilding) return;
    const id = ++ticket;
    if (!fallback && typeof video.requestVideoFrameCallback === 'function') {
      const handle = video.requestVideoFrameCallback((_, meta) => {
        if (id === ticket) next(meta);
      });
      cancel = () => video.cancelVideoFrameCallback(handle);
    } else {
      const handle = requestAnimationFrame(() => {
        if (id === ticket) next();
      });
      cancel = () => cancelAnimationFrame(handle);
    }
  }

  async function rebuild(reason: string) {
    if (closed || rebuilding) return;
    if (attempts >= 3) {
      events.failed('多次恢复识别未成功，请检查模型资源后重试。');
      return;
    }
    rebuilding = true;
    cancel?.();
    ticket++;
    events.interrupted(reason);
    healthySince = malformedSince = 0;
    attempts++;
    try {
      detector.dispose();
      await detector.initialize();
      if (closed) return;
      events.restored();
      rebuilding = false;
      stalled = false;
      lastFrame = performance.now();
      schedule();
    } catch {
      if (closed) return;
      retryAt = performance.now() + attempts * 1000;
    }
  }

  function next(meta?: VideoFrameCallbackMetadata) {
    if (closed || rebuilding) return;
    cancel = undefined;
    if (meta && meta.mediaTime === lastMediaTime) return schedule();
    // Some browsers advance currentTime on every animation tick even
    // when the camera has not produced a new image.
    const decoded = video.getVideoPlaybackQuality?.().totalVideoFrames ?? 0;
    if (!meta && decoded > 0 && decoded === lastDecoded) return schedule();
    const now = performance.now();
    let frame: PoseFrame | null;
    try {
      frame = detector.detect(video, now);
    } catch {
      rebuilding = true;
      healthySince = 0;
      retryAt = now + [1, 750, 2000, 2000][attempts];
      events.interrupted('模型推理异常');
      return;
    }
    if (frame) {
      lastDecoded = decoded;
      lastMediaTime = meta?.mediaTime;
      stalled = false;
      lastFrame = performance.now();
      healthySince ||= now;
      if (now - healthySince > 5000) attempts = 0;
      // A valid empty result is normal when the person steps away.
      let usable: boolean;
      try {
        usable = events.frame(frame, lastFrame - now, meta?.presentedFrames);
      } catch {
        events.failed('画面或动作分析异常，请重新开始。');
        return;
      }
      if (usable || !frame.landmarks.length) {
        malformedSince = 0;
        if (usable) retriedWeak = false;
      } else {
        malformedSince ||= now;
        if (!retriedWeak && now - malformedSince > 3500) {
          retriedWeak = true;
          void rebuild('持续未获得可用肢段');
          return;
        }
      }
    }
    schedule();
  }

  const guard = window.setInterval(() => {
    const now = performance.now();
    if (rebuilding) {
      if (retryAt > 0 && now >= retryAt) {
        retryAt = 0;
        rebuilding = false;
        void rebuild('推理异常，正在恢复');
      }
      return;
    }
    const elapsed = now - lastFrame;
    if (elapsed < 450) return;
    if (!stalled) {
      stalled = true;
      events.interrupted('未收到新视频帧');
      cancel?.();
      fallback = true;
      schedule();
    }
    if (elapsed > 7000) {
      events.failed('摄像头没有新画面，请检查设备后重试。');
    } else if (video.paused && now - lastPlay > 1500) {
      lastPlay = now;
      void video.play().catch(() => {
        /* Keep the bounded stall timeout. */
      });
    }
  }, 150);
  schedule();
  return () => {
    closed = true;
    ticket++;
    cancel?.();
    window.clearInterval(guard);
  };
}
