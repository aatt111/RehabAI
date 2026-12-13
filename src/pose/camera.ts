import { presets, type CameraOptions } from './captureOptions';
const macCamera = /facetime|macbook|built[ -]?in|内建|内置/i;
export function stopCamera(stream: MediaStream | undefined) {
  stream?.getTracks().forEach((track) => track.stop());
}

export function cameraConstraints({
  lens,
  preset,
}: CameraOptions): MediaTrackConstraints & { resizeMode: { ideal: string } } {
  const [width, height] = presets[preset];
  return {
    ...(width && height ? { width: { ideal: width }, height: { ideal: height } } : {}),
    frameRate: { ideal: 30, max: 30 },
    ...(lens === 'user' || lens === 'environment'
      ? { facingMode: { ideal: lens } }
      : { deviceId: { exact: lens } }),
    // Unsupported ideal constraints may be ignored. Always inspect actual settings.
    resizeMode: { ideal: 'none' },
  };
}

export async function openFrontCamera(
  options: CameraOptions = { lens: 'user', preset: 'hd' },
): Promise<MediaStream> {
  const devices = navigator.mediaDevices;
  if (!globalThis.isSecureContext) throw new Error('手机请使用可信的 HTTPS 地址开启摄像头。');
  if (!devices?.getUserMedia) throw new Error('当前浏览器未提供摄像头访问，请在 Safari 或 Chrome 中打开。');
  const stream = await devices.getUserMedia({ video: cameraConstraints(options), audio: false });
  if (options.lens !== 'user') return stream;
  const cameras = (await devices.enumerateDevices?.().catch(() => [])) ?? [];
  const builtIn = cameras.find(({ kind, label }) => kind === 'videoinput' && macCamera.test(label));
  const active = stream.getVideoTracks()[0];
  if (
    !builtIn ||
    active?.getSettings().deviceId === builtIn.deviceId ||
    macCamera.test(active?.label ?? '')
  ) {
    return stream;
  }
  try {
    const preferred = await devices.getUserMedia({
      video: cameraConstraints({ ...options, lens: builtIn.deviceId }),
      audio: false,
    });
    stopCamera(stream);
    return preferred;
  } catch {
    return stream;
  }
}
