// 界面文案：短词、人话、不出现技术名词（不写 MAD、阈值、ROI）。
// 都是函数：语言切换后重新渲染就拿到新语言。

import { isEn, plural, t } from "./i18n";
import type { AutoStopKind, EngineEvent, FeedItem, Mode, Phase, PauseReason, Quality, SessionView, StopReason } from "./types";

// 两种模式都是全自动，只是钓的地方不同，所以按场景叫；说明写在哪钓，不写原理。
export function modeName(m: Mode): string {
  return m === "full" ? t("野钓模式", "Open water") : t("钓鱼机模式", "Fish farm");
}

export function modeHint(m: Mode): string {
  return m === "full" ? t("适用于任意水域", "Works at any water") : t("配合半自动钓鱼机", "With a semi-auto fish farm");
}

export function phaseText(p: Phase): string {
  switch (p) {
    case "idle":
      return t("待机", "Idle");
    case "starting":
      return t("准备中", "Starting");
    case "casting":
      return t("抛竿", "Casting");
    case "waiting":
      return t("等待上钩", "Waiting for a bite");
    case "reeling":
      return t("收竿", "Reeling in");
    case "caught":
      return t("已钓获", "Caught");
    case "paused":
      return t("已暂停", "Paused");
  }
}

export interface Reason {
  title: string;
  hint: string;
  action?: { label: string; kind: "focus" | "recalibrate" | "pickWindow" };
}

/** 条件恢复后会自己继续的暂停（和引擎的 PauseReason::auto_resumes 一致）；这时按热键是"别再自动继续"。 */
export function autoResumes(r: PauseReason): boolean {
  return r !== "user" && r !== "castFailed";
}

export function pauseText(r: PauseReason, key: string): Reason {
  const recalibrate = { label: t("重新校准", "Recalibrate"), kind: "recalibrate" as const };
  switch (r) {
    case "user":
      return { title: t("已暂停", "Paused"), hint: t(`按 ${key} 或点击「继续」恢复钓鱼`, `Press ${key} or click Resume to continue`) };
    case "notForeground":
      return {
        title: t("Minecraft 不在前台", "Minecraft is not in the foreground"),
        hint: t("切回游戏后自动继续", "Resumes automatically when you switch back"),
        action: { label: t("切回游戏", "Switch to game"), kind: "focus" },
      };
    case "windowMissing":
      return {
        title: t("未找到 Minecraft", "Minecraft not found"),
        hint: t("每 2 秒重新查找一次", "Searching again every 2 seconds"),
        action: { label: t("选择窗口", "Pick window"), kind: "pickWindow" },
      };
    case "sizeChanged":
      return {
        title: t("窗口尺寸已改变", "Window size changed"),
        hint: t("需要按新尺寸重新校准，约 10 秒", "Recalibrate for the new size (about 10 s)"),
        action: recalibrate,
      };
    case "rodUnknown":
      return {
        title: t("无法识别鱼竿", "Rod not recognised"),
        hint: t(
          "可能是打开了菜单、切换了物品或校准区域有误。画面恢复后自动继续；如频繁出现，请重新校准",
          "A menu may be open, you switched items, or the calibration is off. It resumes once the view is back; if it keeps happening, recalibrate",
        ),
        action: recalibrate,
      };
    case "castFailed":
      return {
        title: t("抛竿失败", "Cast failed"),
        hint: t(
          `手持物品可能不是鱼竿，或前方没有水面。处理后按 ${key} 继续`,
          `You may not be holding a fishing rod, or there's no water ahead. Fix it, then press ${key}`,
        ),
        action: recalibrate,
      };
    case "userActive":
      return {
        title: t("检测到玩家操作，已暂停", "Paused while you play"),
        hint: t("停止操作数秒后自动继续", "Resumes a few seconds after you stop"),
      };
  }
}

export function stopText(r: StopReason): string {
  switch (r) {
    case "user":
      return t("本次钓鱼结束", "Session ended");
    case "gameClosed":
      return t("Minecraft 已关闭，本次钓鱼结束", "Minecraft closed, session ended");
    case "duration":
      return t("已达到设定时长，已停止", "Stopped: time limit reached");
    case "catches":
      return t("已达到设定条数，已停止", "Stopped: catch limit reached");
    case "deadline":
      return t("已到设定时刻，已停止", "Stopped: scheduled stop time");
  }
}

export function qualityText(q: Quality): string {
  return q === "excellent" ? t("优", "Excellent") : q === "good" ? t("良", "Good") : t("差", "Poor");
}

export function secs(ms: number, digits = 1) {
  const v = (ms / 1000).toFixed(digits);
  return t(`${v} 秒`, `${v} s`);
}

export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function monthDay(m: number, d: number) {
  return isEn() ? `${MONTHS[m - 1]} ${d}` : `${m} 月 ${d} 日`;
}

export function dur(ms: number) {
  const s = Math.round(ms / 1000);
  if (s < 60) return t(`${s} 秒`, `${s} s`);
  const m = Math.floor(s / 60);
  if (m < 60) return t(`${m} 分 ${s % 60} 秒`, `${m} min ${s % 60} s`);
  return t(`${Math.floor(m / 60)} 小时 ${m % 60} 分`, `${Math.floor(m / 60)} h ${m % 60} min`);
}

/** "12 条" / "12 fish" */
export function fish(n: number) {
  return t(`${n} 条`, `${n} fish`);
}

/** 需要玩家留意的事件：抛竿失败，或不是玩家自己造成的暂停。首页单独保留，不会被钓获记录挤掉。 */
export function isIssue(e: EngineEvent): boolean {
  return e.kind === "castFailed" || (e.kind === "paused" && !["user", "userActive", "notForeground"].includes(e.reason));
}

/** 加入一条异常。连续抛竿失败（以及随后的暂停）算同一次，只留最新的。 */
export function addIssue(list: FeedItem[], item: FeedItem): FeedItem[] {
  const e = item.event;
  const same = (e.kind === "castFailed" && e.consecutive > 1) || (e.kind === "paused" && e.reason === "castFailed");
  const rest = same && list[0]?.event.kind === "castFailed" ? list.slice(1) : list;
  return [item, ...rest].slice(0, 100);
}

/** 事件流里的一行；返回 null 表示不显示。 */
export function feedLine(e: EngineEvent): { text: string; sub?: string; tone?: "catch" | "warn" } | null {
  switch (e.kind) {
    case "cast":
      return null; // 每条鱼都会抛一次，主视觉已经在演；列出来只会把有用的信息挤走
    case "catch":
      return { text: t("钓获 1 条", "Caught 1 fish"), sub: t(`上钩用时 ${secs(e.biteWaitMs)}`, `bite after ${secs(e.biteWaitMs)}`), tone: "catch" };
    case "empty":
      return { text: t("等待超时，收竿后重新抛竿", "No bite for too long, recasting"), sub: secs(e.waitedMs, 0) };
    case "bounced":
      return { text: t("抛竿后立即被收回，稍后重新抛竿", "Reeled in right after casting, waiting before recasting"), sub: secs(e.outMs) };
    case "lagged":
      // 高延迟服务器每竿都会有，只提示一次
      return e.count === 1
        ? { text: t("服务器延迟高，抛竿画面会回跳，已自动适应", "High server lag makes the cast jump back; adjusted automatically") }
        : null;
    case "castFailed":
      return { text: t("抛竿失败，重新抛竿", "Cast failed, recasting"), sub: t(`第 ${e.consecutive} 次`, `attempt ${e.consecutive}`), tone: "warn" };
    case "reel":
      return e.cause === "bite" ? { text: t("检测到咬钩，收竿", "Heard a bite, reeling in") } : null;
    case "paused":
      return { text: pauseText(e.reason, "").title, tone: "warn" };
    case "resumed":
      return { text: t("继续", "Resumed") };
    case "stopped":
      return { text: stopText(e.reason), sub: fish(e.catches) };
    default:
      return null;
  }
}

export function clock(ms: number) {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  const p = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${p(m)}:${p(ss)}` : `${p(m)}:${p(ss)}`;
}

export function humanDuration(ms: number) {
  const m = Math.round(ms / 60000);
  if (m < 60) return t(`${m} 分钟`, plural(m, "minute", "minutes"));
  const h = Math.floor(m / 60);
  const mm = m % 60;
  if (mm === 0) return t(`${h} 小时`, plural(h, "hour", "hours"));
  return t(`${h} 小时 ${mm} 分`, `${h} h ${mm} min`);
}

export function timeOf(at: number) {
  const d = new Date(at);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

/** 一天中的第几分钟 → "07:05" */
export function hhmm(min: number) {
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}

type AutoStop = { kind: AutoStopKind; value: number };

export function autoStopText(a: AutoStop): string {
  switch (a.kind) {
    case "none":
      return t("未设置，持续钓鱼", "Off, fishing continues");
    case "minutes":
      return t(`运行 ${humanDuration(a.value * 60_000)}后停止`, `After ${humanDuration(a.value * 60_000)}`);
    case "catches":
      return t(`钓获 ${a.value} 条后停止`, `After ${a.value} fish`);
    case "at":
      return t(`${hhmm(a.value)} 停止`, `At ${hhmm(a.value)}`);
  }
}

/** 本次离自动停止还差多少；ratio 用来画进度，按时刻停没有起点就不画。 */
export function autoStopProgress(a: AutoStop, s: SessionView): { left: string; ratio: number | null } | null {
  const left = (ms: number) => t(`剩余 ${humanDuration(ms)}`, `${humanDuration(ms)} left`);
  if (a.kind === "minutes") {
    const total = a.value * 60_000;
    return { left: left(Math.max(60_000, total - s.activeMs)), ratio: s.activeMs / total };
  }
  if (a.kind === "catches") {
    const n = Math.max(0, a.value - s.catches);
    return { left: t(`剩余 ${n} 条`, `${n} left`), ratio: s.catches / a.value };
  }
  if (a.kind === "at") {
    const d = new Date();
    const min = (a.value - d.getHours() * 60 - d.getMinutes() + 1440) % 1440 || 1440;
    return { left: left(min * 60_000), ratio: null };
  }
  return null;
}
