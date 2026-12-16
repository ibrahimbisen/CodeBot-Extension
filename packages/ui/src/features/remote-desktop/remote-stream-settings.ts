import type { AppTextKey } from "@codebot/i18n";
import { z } from "zod";

export const REMOTE_STREAM_QUALITIES = ["auto", "low", "medium", "high", "max"] as const;
export const REMOTE_STREAM_RESOLUTIONS = ["auto", "native", "1080p", "720p"] as const;
export const REMOTE_STREAM_FRAME_RATES = ["auto", "30", "60"] as const;

export type RemoteStreamQuality = (typeof REMOTE_STREAM_QUALITIES)[number];
export type RemoteStreamResolution = (typeof REMOTE_STREAM_RESOLUTIONS)[number];
export type RemoteStreamFrameRate = (typeof REMOTE_STREAM_FRAME_RATES)[number];

export interface RemoteStreamSettings {
  quality: RemoteStreamQuality;
  resolution: RemoteStreamResolution;
  frameRate: RemoteStreamFrameRate;
  stats: boolean;
}

export const DEFAULT_REMOTE_STREAM_SETTINGS: RemoteStreamSettings = {
  quality: "auto",
  resolution: "auto",
  frameRate: "auto",
  stats: false,
};

export function sameRemoteStream(first: RemoteStreamSettings, second: RemoteStreamSettings): boolean {
  return (
    first.quality === second.quality && first.resolution === second.resolution && first.frameRate === second.frameRate
  );
}

export const REMOTE_STREAM_QUALITY_TEXT = {
  auto: "remoteDesktop.stream.quality.auto",
  low: "remoteDesktop.stream.quality.low",
  medium: "remoteDesktop.stream.quality.medium",
  high: "remoteDesktop.stream.quality.high",
  max: "remoteDesktop.stream.quality.max",
} as const satisfies Record<RemoteStreamQuality, AppTextKey>;

export const REMOTE_STREAM_RESOLUTION_TEXT = {
  auto: "remoteDesktop.stream.resolution.auto",
  native: "remoteDesktop.stream.resolution.native",
  "1080p": "remoteDesktop.stream.resolution.1080p",
  "720p": "remoteDesktop.stream.resolution.720p",
} as const satisfies Record<RemoteStreamResolution, AppTextKey>;

export const REMOTE_STREAM_FRAME_RATE_TEXT = {
  auto: "remoteDesktop.stream.frameRate.auto",
  "30": "remoteDesktop.stream.frameRate.30",
  "60": "remoteDesktop.stream.frameRate.60",
} as const satisfies Record<RemoteStreamFrameRate, AppTextKey>;

export type RemoteStreamChoiceField = Exclude<keyof RemoteStreamSettings, "stats">;

export type RemoteStreamTextKey =
  | (typeof REMOTE_STREAM_QUALITY_TEXT)[RemoteStreamQuality]
  | (typeof REMOTE_STREAM_RESOLUTION_TEXT)[RemoteStreamResolution]
  | (typeof REMOTE_STREAM_FRAME_RATE_TEXT)[RemoteStreamFrameRate];

const QUALITY_BITRATE_KBPS = {
  low: 3_000,
  medium: 10_000,
  high: 20_000,
  max: 50_000,
} as const satisfies Record<Exclude<RemoteStreamQuality, "auto">, number>;

const RESOLUTION_HEIGHT = { "1080p": 1080, "720p": 720 } as const;

export const REMOTE_STREAM_SETTINGS_PARAMETER = "codebotStream";

const remoteStreamSettingsSchema = z.object({
  quality: z.enum(REMOTE_STREAM_QUALITIES).catch("auto"),
  resolution: z.enum(REMOTE_STREAM_RESOLUTIONS).catch("auto"),
  frameRate: z.enum(REMOTE_STREAM_FRAME_RATES).catch("auto"),
  stats: z.boolean().catch(false),
});

export function parseRemoteStreamSettings(value: unknown): RemoteStreamSettings {
  const parsed = remoteStreamSettingsSchema.safeParse(value);
  return parsed.success ? parsed.data : DEFAULT_REMOTE_STREAM_SETTINGS;
}

export interface RemoteStreamOverrides {
  bitrate?: number;
  fps?: number;
  videoSize?: "custom";
  videoSizeCustom?: { width: number; height: number };
}

function evenSide(value: number): number {
  return Math.max(2, Math.round(value / 2) * 2);
}

function streamSize(
  resolution: RemoteStreamResolution,
  display: { width: number; height: number } | undefined,
): { width: number; height: number } | null {
  if (resolution === "auto") return null;
  const width = display && display.width > 0 ? display.width : 1920;
  const height = display && display.height > 0 ? display.height : 1080;
  if (resolution === "native") return { width: evenSide(width), height: evenSide(height) };
  const scale = Math.min(1, RESOLUTION_HEIGHT[resolution] / height);
  return { width: evenSide(width * scale), height: evenSide(height * scale) };
}

export function remoteStreamOverrides(
  settings: RemoteStreamSettings,
  display: { width: number; height: number } | undefined,
): RemoteStreamOverrides | null {
  const overrides: RemoteStreamOverrides = {};
  if (settings.quality !== "auto") overrides.bitrate = QUALITY_BITRATE_KBPS[settings.quality];
  if (settings.frameRate !== "auto") overrides.fps = Number(settings.frameRate);
  const size = streamSize(settings.resolution, display);
  if (size) {
    overrides.videoSize = "custom";
    overrides.videoSizeCustom = size;
  }
  return Object.keys(overrides).length > 0 ? overrides : null;
}

export function remoteViewerSource(viewerUrl: string, grant: string, overrides: RemoteStreamOverrides | null): string {
  const url = new URL(viewerUrl);
  if (url.hostname === "127.0.0.1") {
    url.searchParams.set(REMOTE_STREAM_SETTINGS_PARAMETER, overrides ? JSON.stringify(overrides) : "auto");
  }
  return `${url.toString()}#${grant}`;
}
