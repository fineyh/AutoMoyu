// 与 Rust 端 serde(camelCase) 结构一一对应。

export type Mode = "rodOnly" | "full";
export type Phase = "idle" | "starting" | "casting" | "waiting" | "reeling" | "caught" | "paused";
export type PauseReason = "user" | "notForeground" | "windowMissing" | "sizeChanged" | "rodUnknown" | "castFailed" | "userActive";
export type StopReason = "user" | "gameClosed" | "duration" | "catches" | "deadline";
export type RodState = "in" | "out" | "unknown";
export type Quality = "poor" | "good" | "excellent";
export type Source = "hand" | "hotbar";
export type Lang = "zh" | "en";

export interface RelRect { x: number; y: number; w: number; h: number }

export interface WindowView {
  title: string;
  process: string;
  w: number;
  h: number;
  foreground: boolean;
  pinned: boolean;
}

export interface CalView {
  w: number;
  h: number;
  quality: Quality;
  ratio: number;
  source: Source;
  rel: RelRect;
  accuracy: number;
  createdAt: string;
}

export type CalStep = "prepare" | "countdown" | "sampling" | "analyzing" | "done" | "failed";

export interface CalRunView {
  step: CalStep;
  countdown: number | null;
  progress: number;
  round: number;
  sampling: RodState | null;
  framesIn: number;
  framesOut: number;
  error: string | null;
  result: CalView | null;
  candidates: [Source, RelRect][];
  preview: string | null;
}

export interface SessionView {
  catches: number;
  activeMs: number;
  outForMs: number | null;
  avgBiteMs: number | null;
  resumeInMs: number | null;
}

export interface SignalView {
  dIn: number;
  dOut: number;
  rod: RodState | null;
  audioDb: number | null;
  audioGateDb: number | null;
}

export interface Status {
  phase: Phase;
  pauseReason: PauseReason | null;
  lastStop: StopReason | null;
  mode: Mode;
  session: SessionView | null;
  window: WindowView | null;
  calibration: CalView | null;
  calib: CalRunView | null;
  audio: "process" | "system" | null;
  signal: SignalView | null;
  /** 没注册上的热键（被其他程序占用）。 */
  hotkeyFailed: string[];
  lang: Lang;
  /** 系统开启了空间音效（Dolby Atmos 等），全自动只能改录整机声音。 */
  spatialSound: boolean;
}

export type EngineEvent =
  | { kind: "started" }
  | { kind: "cast" }
  | { kind: "castFailed"; consecutive: number }
  | { kind: "reel"; cause: "bite" | "timeout" }
  | { kind: "catch"; biteWaitMs: number; total: number }
  | { kind: "empty"; waitedMs: number }
  | { kind: "bounced"; outMs: number }
  | { kind: "lagged"; inMs: number; count: number }
  | { kind: "paused"; reason: PauseReason }
  | { kind: "resumed" }
  | { kind: "stopped"; reason: StopReason; catches: number; activeMs: number }
  | { kind: "phase"; phase: Phase; reason: PauseReason | null };

export interface FeedItem { at: number; event: EngineEvent }

export type Theme = "system" | "light" | "dark";
export type AutoStopKind = "none" | "minutes" | "catches" | "at";
export type Sensitivity = "low" | "normal" | "high";

export interface WindowMatch { process: string; title: string }

export interface Settings {
  version: number;
  mode: Mode;
  biteSource: "audio" | "visual";
  hotkeys: { toggle: string; overlay: string };
  autoStop: { kind: AutoStopKind; value: number };
  ui: { theme: Theme; language: "auto" | Lang; alwaysOnTop: boolean; closeToTray: boolean; overlay: boolean; catchSound: boolean };
  notify: { onStop: boolean; onError: boolean };
  update: { auto: boolean; channel: "stable" | "beta"; skipVersion: string | null };
  advanced: {
    clickHoldMs: number;
    maxWaitS: number;
    focusGuard: boolean;
    takeover: boolean;
    takeoverIdleS: number;
    window: WindowMatch | null;
    biteSensitivity: Sensitivity;
    debugOverlay: boolean;
  };
  onboarded: boolean;
  /** 选过模式了；首次运行向导里必须先选。 */
  modeChosen: boolean;
}

export type DeepPartial<T> = { [K in keyof T]?: T[K] extends object | null ? DeepPartial<NonNullable<T[K]>> | T[K] : T[K] };

export interface GameWindow {
  hwnd: number;
  pid: number;
  process: string;
  title: string;
  w: number;
  h: number;
  minimized: boolean;
}

export interface StatsView {
  summary: {
    catches: number;
    activeMs: number;
    sessions: number;
    since: string | null;
    todayCatches: number;
    avgBiteMs: number | null;
  };
  days: { date: string; catches: number }[];
  biteBuckets: { label: string; count: number }[];
  /** 最近几场；更多用 api.sessions 取。 */
  recent: SessionRow[];
}

export interface SessionRow {
  id: number;
  startedAt: string;
  activeMs: number;
  catches: number;
  mode: Mode;
  source: "app" | "legacy";
  stopReason: string | null;
}

export interface UpdateInfo { version: string; current: string; notes: string | null; date: string | null }

export interface AppInfo { version: string; dataDir: string }
