export const presets = {
  hd: [1280, 720],
  fullHD: [1920, 1080],
  standard: [1280, 960],
  native: [],
} as const;
export interface CameraOptions {
  lens: string;
  preset: keyof typeof presets;
}
