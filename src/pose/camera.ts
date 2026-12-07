const macCamera = /facetime|macbook|built[ -]?in|内建|内置/i;

export function stopCamera(stream: MediaStream | undefined) {
  stream?.getTracks().forEach((track) => track.stop());
}

export async function openFrontCamera(): Promise<MediaStream> {
  const devices = navigator.mediaDevices;
  if (!globalThis.isSecureContext) throw new Error('手机请使用可信的 HTTPS 地址开启摄像头。');
  if (!devices?.getUserMedia) throw new Error('当前浏览器未提供摄像头访问，请在 Safari 或 Chrome 中打开。');

  const quality = { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 30 } };
  const stream = await devices.getUserMedia({
    video: { ...quality, facingMode: { ideal: 'user' } }, audio: false,
  });
  const cameras = await devices.enumerateDevices().catch(() => []);
  const builtIn = cameras.find(({ kind, label }) => kind === 'videoinput' && macCamera.test(label));
  const active = stream.getVideoTracks()[0];
  if (!builtIn || active?.getSettings().deviceId === builtIn.deviceId || macCamera.test(active?.label ?? '')) {
    return stream;
  }

  try {
    const preferred = await devices.getUserMedia({
      video: { ...quality, deviceId: { exact: builtIn.deviceId } }, audio: false,
    });
    stopCamera(stream);
    return preferred;
  } catch {
    return stream;
  }
}
