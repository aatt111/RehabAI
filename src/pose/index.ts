import type { Mask, MaskReceiver } from './anatomy/matte';
import type { Landmark, PoseDetector } from '../types';

export type PoseModel = 'full' | 'lite';

interface VisionLandmarker {
  detectForVideo(
    video: HTMLVideoElement,
    timestampMs: number,
  ): { landmarks: Landmark[][]; segmentationMasks?: Mask[] };
  close(): void;
}

interface VisionModule {
  FilesetResolver: { forVisionTasks(root: string): Promise<unknown> };
  PoseLandmarker: {
    createFromOptions(
      files: unknown,
      options: {
        baseOptions: { modelAssetPath: string; delegate: 'CPU' };
        runningMode: 'VIDEO';
        numPoses: number;
        minPoseDetectionConfidence: number;
        minPosePresenceConfidence: number;
        minTrackingConfidence: number;
        outputSegmentationMasks: boolean;
      },
    ): Promise<VisionLandmarker>;
  };
}

async function loadLandmarker(model: PoseModel, outputSegmentationMasks = false): Promise<VisionLandmarker> {
  const assets = new URL(`${import.meta.env.BASE_URL}pose-assets/`, window.location.href);
  const moduleFile = import.meta.env.VITE_POSE_VISION_MODULE ?? 'vision_bundle.mjs';
  const moduleUrl = new URL(moduleFile, assets).href;
  const { FilesetResolver, PoseLandmarker }: VisionModule = await import(/* @vite-ignore */ moduleUrl);
  const files = await FilesetResolver.forVisionTasks(new URL('wasm', assets).href);
  return PoseLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: new URL(`pose_landmarker_${model}.task`, assets).href, delegate: 'CPU' },
    runningMode: 'VIDEO',
    numPoses: 1,
    minPoseDetectionConfidence: model === 'full' ? 0.4 : 0.5,
    minPosePresenceConfidence: model === 'full' ? 0.42 : 0.5,
    minTrackingConfidence: 0.5,
    outputSegmentationMasks,
  });
}

export function createPoseDetector(
  model: PoseModel = 'full',
  load?: (model: PoseModel) => Promise<VisionLandmarker>,
): PoseDetector & { useSegmentation(receive: MaskReceiver): void } {
  let receiveMask: MaskReceiver | undefined;
  let landmarker: VisionLandmarker | undefined;
  let pending: Promise<void> | undefined;
  let generation = 0;
  let lastVideo: HTMLVideoElement | undefined;
  let lastMediaTime = -Infinity;
  let lastTimestamp = -Infinity;

  return {
    useSegmentation(receive) {
      receiveMask = receive;
    },
    initialize() {
      if (landmarker) return Promise.resolve();
      if (pending) return pending;
      const initializingGeneration = generation;
      const loading = load
        ? load(model)
        : receiveMask
          ? loadLandmarker(model, true).catch(() => loadLandmarker(model))
          : loadLandmarker(model);
      pending = loading
        .then((loaded) => {
          if (initializingGeneration === generation) landmarker = loaded;
          else loaded.close();
        })
        .catch((cause: unknown) => {
          throw new Error('姿态模型加载失败，请检查 MediaPipe 本地资源。', { cause });
        })
        .finally(() => {
          if (initializingGeneration === generation) pending = undefined;
        });
      return pending;
    },
    detect(video, timestampMs) {
      const { currentTime, readyState, videoWidth, videoHeight } = video;
      if (
        !landmarker ||
        readyState < 2 ||
        !videoWidth ||
        !videoHeight ||
        !Number.isFinite(timestampMs) ||
        !Number.isFinite(currentTime) ||
        timestampMs < 0 ||
        timestampMs <= lastTimestamp ||
        (video === lastVideo && currentTime === lastMediaTime)
      )
        return null;

      lastVideo = video;
      lastMediaTime = currentTime;
      lastTimestamp = timestampMs;
      const result = landmarker.detectForVideo(video, timestampMs);
      const points = result.landmarks[0];
      try {
        receiveMask?.(timestampMs, points?.length === 33 ? result.segmentationMasks?.[0] : undefined);
      } catch {
        // A platform-specific mask conversion failure must not invalidate pose tracking.
      } finally {
        for (const mask of result.segmentationMasks ?? []) {
          try {
            mask.close();
          } catch {
            // A lost mask context must not discard valid landmark observations.
          }
        }
      }
      const valid =
        points?.length === 33 &&
        points.every(
          ({ x, y, z, visibility }) =>
            Number.isFinite(x) &&
            Number.isFinite(y) &&
            Number.isFinite(z) &&
            (visibility === undefined || Number.isFinite(visibility)),
        );
      const landmarks = valid
        ? points.map(({ x, y, z, visibility }) =>
            visibility === undefined ? { x, y, z } : { x, y, z, visibility },
          )
        : [];
      return { timestampMs, landmarks, imageWidth: videoWidth, imageHeight: videoHeight };
    },
    dispose() {
      generation++;
      pending = undefined;
      const active = landmarker;
      landmarker = undefined;
      lastVideo = undefined;
      lastMediaTime = -Infinity;
      lastTimestamp = -Infinity;
      active?.close();
    },
  };
}
