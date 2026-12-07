import { describe, expect, it, vi } from 'vitest';
import { createPoseDetector } from '../../src/pose';
import { standingFlyDemo } from '../../src/pose/standing-fly-demo';

const videoFrame = () => {
  const video = document.createElement('video');
  Object.defineProperties(video, {
    readyState: { value: 2, configurable: true },
    videoWidth: { value: 1280 },
    videoHeight: { value: 720 },
  });
  return video;
};

describe('A module PoseDetector', () => {
  it('preserves the 33 official indices, low visibility, dimensions and frame time', async () => {
    const original = standingFlyDemo.frames[7].landmarks;
    const detectForVideo = vi.fn(() => ({ landmarks: [original] }));
    const close = vi.fn();
    const load = vi.fn(async () => ({ detectForVideo, close }));
    const detector = createPoseDetector('full', load);
    const video = videoFrame();
    expect(detector.detect(video, 25)).toBeNull();
    await Promise.all([detector.initialize(), detector.initialize()]);
    expect(load).toHaveBeenCalledExactlyOnceWith('full');
    const frame = detector.detect(video, 25);
    expect(frame).toEqual({ timestampMs: 25, imageWidth: 1280, imageHeight: 720, landmarks: original });
    expect(frame?.landmarks[15].visibility).toBe(.12);
    expect(frame?.landmarks[15]).not.toBe(original[15]);
    expect(detector.detect(video, 26)).toBeNull();
    video.currentTime = 1;
    expect(detector.detect(video, 24)).toBeNull();
    expect(detector.detect(video, 30)).not.toBeNull();
    expect(detectForVideo).toHaveBeenCalledTimes(2);
    detector.dispose();
    detector.dispose();
    expect(close).toHaveBeenCalledTimes(1);
    expect(detector.detect(video, 35)).toBeNull();
  });

  it('reports processed empty frames and suppresses unready frames', async () => {
    const detectForVideo = vi.fn(() => ({ landmarks: [] }));
    const detector = createPoseDetector('full', async () => ({ detectForVideo, close() {} }));
    await detector.initialize();
    expect(detector.detect(document.createElement('video'), 0)).toBeNull();
    expect(detectForVideo).not.toHaveBeenCalled();
    expect(detector.detect(videoFrame(), 0)).toEqual({
      timestampMs: 0, imageWidth: 1280, imageHeight: 720, landmarks: [],
    });
  });

  it('reports a model-load failure and allows a later retry', async () => {
    const detectForVideo = vi.fn(() => ({ landmarks: [] }));
    const load = vi.fn(async () => ({ detectForVideo, close() {} }))
      .mockRejectedValueOnce(new Error('model missing'));
    const detector = createPoseDetector('full', load);
    await expect(detector.initialize()).rejects.toThrow('姿态模型加载失败');
    expect(detector.detect(videoFrame(), 0)).toBeNull();
    await detector.initialize();
    expect(detector.detect(videoFrame(), 0)?.landmarks).toEqual([]);
  });

  it('closes initialization that finishes after stopping, then allows restart', async () => {
    const first = { detectForVideo: vi.fn(() => ({ landmarks: [] })), close: vi.fn() };
    const second = { detectForVideo: vi.fn(() => ({ landmarks: [] })), close: vi.fn() };
    let resolve!: (value: typeof first) => void;
    const load = vi.fn(async () => second).mockImplementationOnce(
      () => new Promise((r) => { resolve = r; }),
    );
    const detector = createPoseDetector('full', load);
    const pending = detector.initialize();
    detector.dispose();
    await detector.initialize();
    resolve(first);
    await pending;
    expect(first.close).toHaveBeenCalledTimes(1);
    detector.detect(videoFrame(), 1);
    expect(second.detectForVideo).toHaveBeenCalledTimes(1);
    detector.dispose();
    expect(second.close).toHaveBeenCalledTimes(1);
  });
});

it('labels the sample and covers motion, reduced visibility, absence and recovery in order', () => {
  expect(standingFlyDemo.source).toBe('demo');
  const { frames } = standingFlyDemo;
  const spread = (index: number) => frames[index].landmarks[15].x - frames[index].landmarks[16].x;
  expect(spread(0)).toBeGreaterThan(spread(3));
  expect(spread(6)).toBeCloseTo(spread(0));
  expect(frames[7].landmarks[15].visibility).toBe(.12);
  expect(frames[8].landmarks).toEqual([]);
  expect(frames[9].landmarks).toHaveLength(33);
  expect(frames.every((frame, index) => index === 0 || frame.timestampMs > frames[index - 1].timestampMs)).toBe(true);
});
