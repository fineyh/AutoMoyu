// 游戏内浮层（独立的透明窗口，鼠标穿透，不被截图捕获）。
// 人在游戏里只看得到这里，所以暂停原因、校准的准备/结果都要写出来，并说清楚下一步按什么。
// 平时是左上角一个状态胶囊；开了调试浮层时窗口铺满客户区，额外画出识别框。

import { t } from "../lib/i18n";
import { useStore } from "../lib/store";
import { phaseText, qualityText } from "../lib/text";
import type { CalRunView, PauseReason } from "../lib/types";

type Line = { text: string; extra?: string; warn?: boolean };

function calibLine(c: CalRunView, key: string, modeChosen: boolean, inSession: boolean): Line {
  switch (c.step) {
    case "prepare":
      return modeChosen
        ? { text: t("需要校准", "Calibration needed"), extra: t(`拿好鱼竿对准水面，按 ${key} 开始`, `Hold the rod, aim at water, press ${key}`), warn: true }
        : { text: t("先在 AutoMoyu 窗口里选择钓鱼模式", "Pick a fishing mode in the AutoMoyu window first"), warn: true };
    case "countdown":
      return { text: t("校准即将开始", "Calibration starting") };
    case "sampling":
    case "analyzing":
      return { text: t("校准中 · 别动鼠标", "Calibrating · keep the mouse still") };
    case "failed":
      return { text: `${t("校准没成功", "Calibration didn't work")}${t("：", ": ")}${c.error ?? ""}`, extra: t(`按 ${key} 重试`, `${key} to retry`), warn: true };
    case "done": {
      const go = inSession ? t(`按 ${key} 继续钓鱼`, `${key} to resume`) : t(`按 ${key} 开始钓鱼`, `${key} to start fishing`);
      return c.result?.quality === "poor"
        ? { text: t("校准完成，但信号差，建议再校准一次", "Calibrated, but the signal is poor. Calibrating again is recommended"), extra: go, warn: true }
        : { text: `${t("校准完成 · 信号", "Calibrated · signal ")}${c.result ? qualityText(c.result.quality) : ""}`, extra: go };
    }
  }
}

function pauseLine(r: PauseReason, key: string, resumeInMs: number | null | undefined): Line {
  switch (r) {
    case "userActive": {
      const n = resumeInMs != null ? Math.ceil(resumeInMs / 1000) : null;
      return {
        text: t("你在操作", "You're playing"),
        extra: n != null ? t(`${n}s 后继续 · 按 ${key} 保持暂停`, `resuming in ${n}s · ${key} to stay paused`) : undefined,
      };
    }
    case "castFailed":
      return { text: t("没甩出去", "The cast didn't go out"), extra: t(`检查鱼竿和水面，再按 ${key}`, `check the rod and water, then ${key}`) };
    case "rodUnknown":
      return { text: t("认不出鱼竿", "Can't recognise the rod"), extra: t("画面恢复后自动继续", "resumes once the view is back") };
    case "sizeChanged":
      return { text: t("窗口大小变了", "Window size changed"), extra: t("请在 AutoMoyu 窗口里重新校准", "recalibrate in the AutoMoyu window") };
    default:
      return { text: t("已暂停", "Paused"), extra: t(`按 ${key} 继续`, `${key} to resume`) };
  }
}

export function Overlay() {
  const st = useStore((s) => s.status);
  const settings = useStore((s) => s.settings);
  const debug = settings?.advanced.debugOverlay;
  if (!st) return null;
  const c = st.calib;
  const key = settings?.hotkeys.toggle ?? "F6";
  let line: Line;
  if (c) line = calibLine(c, key, settings?.modeChosen ?? true, !!st.session);
  else if (st.pauseReason) line = { ...pauseLine(st.pauseReason, key, st.session?.resumeInMs), warn: true };
  else if (st.phase === "waiting" && st.session?.outForMs != null)
    line = { text: phaseText(st.phase), extra: `${(st.session.outForMs / 1000).toFixed(1)}s` };
  else line = { text: phaseText(st.phase), warn: st.phase === "paused" };
  const roi = st.calibration?.rel;
  return (
    <div className="fixed inset-0">
      <div className="hud" style={{ left: debug ? 16 : 0, top: debug ? 16 : 0 }}>
        <i className={line.warn ? "p" : ""} />
        {c?.step === "countdown" && c.countdown != null ? <span className="cd">{c.countdown}</span> : null}
        <span className="tx">{line.text}</span>
        {line.extra && <span className="ex num">{line.extra}</span>}
        {st.session && !c && (
          <>
            <span className="sep" />
            {t("本次 ", "")}
            <b>{st.session.catches}</b>
            {t(" 条", " fish")}
          </>
        )}
      </div>
      {debug && roi && (
        <div
          className="roi chosen"
          style={{ left: `${roi.x * 100}%`, top: `${roi.y * 100}%`, width: `${roi.w * 100}%`, height: `${roi.h * 100}%` }}
        >
          <span>
            {st.signal?.rod === "in" ? t("收回", "reeled in") : st.signal?.rod === "out" ? t("甩出", "cast out") : t("识别区域", "detection area")}
            {st.signal ? ` · ${st.signal.dIn.toFixed(0)}/${st.signal.dOut.toFixed(0)}` : ""}
          </span>
        </div>
      )}
    </div>
  );
}
