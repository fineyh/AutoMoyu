// 浏览器预览用的假后端（pnpm web）。?mock=idle|running|paused|takeover|firstrun|prepare|failed|calib|done|nowin|update|spatial|hotkey|empty 切换场景，
// &stop=catches|minutes|at 设自动停止，&reason=<PauseReason> 指定 paused 的原因，&view=overlay 看浮层，&version= 指定当前版本，&issues 模拟异常，&lang=en|zh 指定语言。
// 只用于看界面，打包进 Tauri 后不会走到这里。

import { sceneUrl } from "./scene";
import type { FeedItem, PauseReason, SessionRow, Settings, StatsView, Status } from "./types";

const params = new URLSearchParams(location.search);
const scene = params.get("mock") ?? "running";
const lang = params.get("lang");
const listeners = new Map<string, Set<(p: unknown) => void>>();
const emit = (e: string, p: unknown) => listeners.get(e)?.forEach((cb) => cb(p));

const settings: Settings = {
  version: 1,
  mode: scene === "spatial" || params.get("mode") === "full" ? "full" : "rodOnly",
  biteSource: "audio",
  hotkeys: { toggle: "F6", overlay: "F7" },
  autoStop: ({ catches: { kind: "catches", value: 50 }, minutes: { kind: "minutes", value: 60 }, at: { kind: "at", value: 420 } } as const)[params.get("stop") ?? ""] ?? { kind: "none", value: 0 },
  ui: { theme: "system", language: lang === "en" || lang === "zh" ? lang : "auto", alwaysOnTop: false, closeToTray: true, overlay: true, catchSound: false },
  notify: { onStop: true, onError: true },
  update: { auto: true, channel: "beta", skipVersion: null },
  advanced: { clickHoldMs: 90, maxWaitS: 60, focusGuard: true, takeover: true, takeoverIdleS: 5, window: null, biteSensitivity: "normal", debugOverlay: false },
  onboarded: scene !== "firstrun",
  modeChosen: scene !== "firstrun",
};

// 区域数值取自一次真实校准
const cal = {
  w: 1920, h: 1080, quality: "excellent" as const, ratio: 43.9, source: "hand" as const,
  rel: { x: 0.7589, y: 0.7661, w: 0.0112, h: 0.0169 }, accuracy: 1, createdAt: "2026-09-26T12:00:00+08:00",
};

let t = 0;
let catches = 23;
const status = (): Status => {
  const base: Status = {
    phase: "idle", pauseReason: null, lastStop: null, mode: settings.mode, session: null,
    window: { title: "Minecraft", process: "Minecraft.Windows.exe", w: 1920, h: 1080, foreground: true, pinned: false },
    calibration: cal, calib: null, audio: settings.mode === "full" ? "process" : null, signal: null, hotkeyFailed: scene === "hotkey" ? ["F6"] : [], spatialSound: scene === "spatial",
    lang: settings.ui.language !== "auto" ? settings.ui.language : navigator.language.toLowerCase().startsWith("zh") ? "zh" : "en",
  };
  if (scene === "nowin") return { ...base, window: null, calibration: null };
  if (scene === "idle" || scene === "update" || scene === "spatial" || scene === "hotkey" || scene === "empty") return base;
  if (scene === "firstrun" || scene === "prepare" || scene === "failed") {
    return {
      ...base,
      calibration: null,
      calib: {
        step: scene === "failed" ? "failed" : "prepare", countdown: null, progress: 0, round: 1, sampling: null,
        framesIn: 0, framesOut: 0,
        error: scene !== "failed" ? null : base.lang === "en"
          ? "Casting barely changed the picture: you may not be holding a fishing rod, or there's no water in front of you"
          : "抛竿前后画面几乎没有变化，手持物品可能不是鱼竿，或前方没有水面",
        result: null,
        candidates: [["hand", { x: 0.5, y: 0.4508, w: 0.5, h: 0.5492 }], ["hotbar", { x: 0.3013, y: 0.8508, w: 0.3987, h: 0.1492 }]],
        preview: scene === "failed" ? sceneUrl : null,
      },
    };
  }
  if (scene === "calib" || scene === "done") {
    return {
      ...base,
      calib: {
        step: scene === "done" ? "done" : "sampling", countdown: null, progress: 0.62, round: 2, sampling: "out",
        framesIn: 20, framesOut: 17, error: null, result: scene === "done" ? cal : null,
        candidates: [["hand", { x: 0.5, y: 0.4508, w: 0.5, h: 0.5492 }], ["hotbar", { x: 0.3013, y: 0.8508, w: 0.3987, h: 0.1492 }]],
        preview: sceneUrl,
      },
    };
  }
  const cyc = t % 120; // 8 秒一条
  const pausedBy = scene === "paused" ? ((params.get("reason") as PauseReason | null) ?? "notForeground") : scene === "takeover" ? "userActive" : null;
  const phase = pausedBy ? "paused" : cyc < 6 ? "casting" : cyc < 100 ? "waiting" : cyc < 106 ? "reeling" : "caught";
  return {
    ...base,
    phase,
    pauseReason: pausedBy,
    session: {
      catches, activeMs: 724_000 + t * 66, outForMs: phase === "waiting" ? (cyc - 6) * 66 : null, avgBiteMs: 8100,
      resumeInMs: pausedBy === "userActive" ? 5000 - ((t * 66) % 5000) : null,
    },
    signal: { dIn: 3.1, dOut: 18.4, rod: "out", audioDb: -48.2, audioGateDb: -31.5 },
  };
};

const feed: FeedItem[] = [];
setInterval(() => {
  t++;
  if (scene === "running" && t % 120 === 106) {
    catches++;
    const at = Date.now();
    emit("engine-event", { at, event: { kind: "catch", biteWaitMs: 6200 + ((t * 37) % 5000), total: catches } });
    setTimeout(() => emit("engine-event", { at: Date.now(), event: { kind: "cast" } }), 700);
  }
  emit("status", status());
}, 66);

function makeSessions(limit: number): SessionRow[] {
  const rows: SessionRow[] = [];
  for (let i = 0; i < Math.min(limit, 36); i++) {
    const d = new Date();
    d.setDate(d.getDate() - Math.floor(i * 1.6));
    d.setHours(23 - ((i * 7) % 15), (i * 23) % 60, 0, 0);
    const catches = (i * 37 + 23) % 143;
    rows.push({ id: 36 - i, startedAt: d.toISOString(), activeMs: catches * 31_000 + 12_000, catches, mode: i % 3 ? "rodOnly" : "full", source: i > 33 ? "legacy" : "app", stopReason: "user" });
  }
  return rows;
}

function makeStats(n: number): StatsView {
  if (scene === "empty") {
    return { summary: { catches: 0, activeMs: 0, sessions: 0, since: null, todayCatches: 0, avgBiteMs: null }, days: [], biteBuckets: [], recent: [] };
  }
  const day = (back: number, h = 0, m = 0) => {
    const d = new Date();
    d.setDate(d.getDate() - back);
    d.setHours(h, m, 0, 0);
    return d;
  };
  const daily = [23, 64, 0, 141, 85, 33, 12, 0, 0, 52, 97, 118, 40, 0, 61, 75, 20, 0, 0, 88, 132, 45, 30, 0, 72, 66, 0, 18, 95, 57];
  const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return {
    summary: { catches: 1424, activeMs: 14_373_820, sessions: 36, since: ymd(day(29)), todayCatches: 23, avgBiteMs: 8100 },
    days: Array.from({ length: n }, (_, i) => ({ date: ymd(day(n - 1 - i)), catches: daily[n - 1 - i] })),
    biteBuckets: [
      { label: "<5", count: 218 }, { label: "5–10", count: 661 }, { label: "10–15", count: 329 },
      { label: "15–20", count: 129 }, { label: "20–30", count: 64 }, { label: "30+", count: 23 },
    ],
    recent: [
      { id: 5, startedAt: day(0, 9, 12).toISOString(), activeMs: 242_000, catches: 23, mode: "full", source: "app", stopReason: "user" },
      { id: 4, startedAt: day(1, 20, 37).toISOString(), activeMs: 642_000, catches: 64, mode: "rodOnly", source: "app", stopReason: "catches" },
      { id: 3, startedAt: day(3, 23, 5).toISOString(), activeMs: 4_152_000, catches: 141, mode: "rodOnly", source: "app", stopReason: "duration" },
      { id: 2, startedAt: day(4, 14, 23).toISOString(), activeMs: 12_000, catches: 0, mode: "full", source: "app", stopReason: "user" },
      { id: 1, startedAt: day(5, 5, 24).toISOString(), activeMs: 257_000, catches: 33, mode: "full", source: "legacy", stopReason: "user" },
    ],
  };
}

export async function mockInvoke(cmd: string, args?: Record<string, unknown>): Promise<unknown> {
  switch (cmd) {
    case "get_status": return status();
    case "get_settings": return structuredClone(settings);
    case "set_settings": {
      const patch = (args?.patch ?? {}) as Record<string, unknown>;
      for (const [k, v] of Object.entries(patch)) {
        const cur = (settings as unknown as Record<string, unknown>)[k];
        (settings as unknown as Record<string, unknown>)[k] =
          v && typeof v === "object" && !Array.isArray(v) && cur && typeof cur === "object" ? { ...cur, ...v } : v;
      }
      if ("mode" in patch) settings.modeChosen = true;
      emit("settings-changed", structuredClone(settings));
      emit("status", status());
      return structuredClone(settings);
    }
    case "get_stats": return makeStats((args?.days as number | undefined) ?? 7);
    case "get_sessions": return makeSessions(args?.limit as number);
    case "list_game_windows":
      return [{ hwnd: 1, pid: 42, process: "Minecraft.Windows.exe", title: "Minecraft", w: 1920, h: 1080, minimized: false }];
    case "app_info": return { version: params.get("version") ?? (scene === "update" ? "1.0.0-beta.1" : "1.0.0"), dataDir: "C:\\Users\\me\\AppData\\Roaming\\AutoMoyu" };
    case "update_check":
      return scene === "update"
        ? {
            version: "1.0.0-beta.2", current: "1.0.0-beta.1", date: null,
            notes:
              "\n- 修好了一个问题\n- 统计页加了一张图\n- 托盘菜单可以直接切换模式\n- 浮层位置会记住\n- 校准更快了\n- 自动停止条件多了一项\n\n**English**\n\n- Fixed a problem\n- Added a chart to the stats page\n- Switch modes right from the tray menu\n- The overlay remembers where you put it\n- Calibration is faster\n- One more auto-stop condition\n\n---\n\n安装：…\n\nInstall: …",
          }
        : null;
    case "update_download": return new Promise((r) => setTimeout(r, 1500));
    default: return null;
  }
}

export function mockListen(event: string, cb: (p: unknown) => void) {
  if (!listeners.has(event)) listeners.set(event, new Set());
  listeners.get(event)!.add(cb);
  if (event === "engine-event" && feed.length === 0 && scene === "running") {
    const now = Date.now();
    [
      { at: now - 1000, event: { kind: "cast" } },
      { at: now - 2000, event: { kind: "catch", biteWaitMs: 7900, total: 23 } },
      { at: now - 11000, event: { kind: "cast" } },
      { at: now - 12000, event: { kind: "catch", biteWaitMs: 11200, total: 22 } },
    ].reverse().forEach((f) => setTimeout(() => cb(f), 10));
    if (params.has("issues")) {
      [
        { at: now - 1_900_000, event: { kind: "paused", reason: "rodUnknown" } },
        { at: now - 700_000, event: { kind: "castFailed", consecutive: 1 } },
        { at: now - 695_000, event: { kind: "castFailed", consecutive: 2 } },
      ].forEach((f) => setTimeout(() => cb(f), 5));
    }
  }
  return () => listeners.get(event)!.delete(cb);
}
