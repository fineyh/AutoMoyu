// 首页：模式 → 主视觉 → 需要处理的提示 → 主按钮 → 三个数字 → 游戏与自动停止 → 动态。

import { Gamepad2, Square } from "lucide-react";
import { useEffect, useState } from "react";

import { AutoStopItem } from "../components/AutoStop";
import { Hero } from "../components/Hero";
import { UpdateBanner } from "../components/UpdateBanner";
import { Item, Note, Section, Segmented, Sheet, Signal, WindowPicker } from "../components/ui";
import { api } from "../lib/api";
import { plural, t } from "../lib/i18n";
import { useStore } from "../lib/store";
import { autoResumes, clock, feedLine, modeHint, modeName, pauseText, stopText, timeOf } from "../lib/text";
import type { FeedItem, Mode, StatsView } from "../lib/types";

function FeedRow({ item }: { item: FeedItem }) {
  const line = feedLine(item.event);
  if (!line) return null;
  return (
    <div className="item">
      <time>{timeOf(item.at)}</time>
      <span className={line.tone === "catch" ? "c" : line.tone === "warn" ? "w" : ""}>{line.text}</span>
      {line.sub && <span className="sub">{line.sub}</span>}
    </div>
  );
}

export function Home() {
  const status = useStore((s) => s.status);
  const settings = useStore((s) => s.settings);
  const feed = useStore((s) => s.feed);
  const issues = useStore((s) => s.issues);
  const patch = useStore((s) => s.patchSettings);
  const setTab = useStore((s) => s.setTab);
  const [stats, setStats] = useState<StatsView | null>(null);
  const [picker, setPicker] = useState(false);
  const [showIssues, setShowIssues] = useState(false);

  const session = status?.session ?? null;
  const running = !!session;
  const paused = status?.phase === "paused";
  const key = settings?.hotkeys.toggle ?? "F6";

  useEffect(() => {
    if (!running) api.stats().then(setStats).catch(() => {});
  }, [running]);

  const win = status?.window;
  const cal = status?.calibration;
  let reason = paused && status?.pauseReason ? pauseText(status.pauseReason, key) : null;
  if (reason && status?.pauseReason === "userActive" && session?.resumeInMs != null) {
    const n = Math.ceil(session.resumeInMs / 1000);
    reason = { ...reason, hint: t(`停止操作 ${n} 秒后自动继续`, `Resuming in ${n} s if you stay idle`) };
  }

  const act = (kind: "focus" | "recalibrate" | "pickWindow") => {
    if (kind === "focus") void api.focusGame();
    if (kind === "recalibrate") void api.calOpen();
    if (kind === "pickWindow") setPicker(true);
  };

  let primary: { label: string; onClick: () => void; quiet?: boolean };
  if (!running) {
    primary = cal
      ? { label: t("开始钓鱼", "Start fishing"), onClick: () => void api.start() }
      : { label: t("开始校准", "Calibrate"), onClick: () => void api.calOpen() };
  } else if (paused && status?.pauseReason && autoResumes(status.pauseReason)) {
    // 自动暂停会自己恢复，按钮（和热键）的作用是让它别再自动继续
    primary = { label: t("保持暂停", "Stay paused"), onClick: () => void api.togglePause(), quiet: true };
  } else if (paused) {
    primary = { label: t("继续", "Resume"), onClick: () => void api.togglePause() };
  } else {
    primary = { label: t("暂停", "Pause"), onClick: () => void api.togglePause(), quiet: true };
  }

  const rate = session && session.activeMs > 60_000 ? Math.round((session.catches * 3_600_000) / session.activeMs) : null;
  const lastStop = !running && status?.lastStop && status.lastStop !== "user" ? stopText(status.lastStop) : null;
  const avgBite = stats?.summary.avgBiteMs;
  const lines = feed.filter((f) => feedLine(f.event));
  const listen =
    status?.mode === "full" && running
      ? status.audio === "system"
        ? t("采集系统整体声音", "all system audio")
        : status.audio
          ? t("声音检测咬钩", "listening for bites")
          : t("无法采集声音，仅在超时后收竿", "no audio, reels in on timeout only")
      : null;

  return (
    <>
      <UpdateBanner />
      <Segmented<Mode>
        size="big"
        label={t("模式", "Mode")}
        value={status?.mode}
        disabled={running}
        onChange={(mode) => void patch({ mode })}
        options={[
          { value: "rodOnly", label: modeName("rodOnly"), sub: modeHint("rodOnly") },
          { value: "full", label: modeName("full"), sub: modeHint("full") },
        ]}
      />

      <Hero />

      {!!status?.hotkeyFailed.length && (
        <Note
          title={t(`热键 ${status.hotkeyFailed.join("、")} 被占用`, `${status.hotkeyFailed.join(", ")} is taken by another app`)}
          hint={t("该热键在游戏中无效，请更换按键", "This hotkey will not work in game. Choose a different key")}
        >
          <button className="ghost" onClick={() => setTab("settings")}>
            {t("更换", "Change")}
          </button>
        </Note>
      )}
      {status?.spatialSound && status.mode === "full" && (
        <Note
          title={t("系统已开启空间音效", "Spatial sound is on")}
          hint={t("会影响咬钩识别，其他软件的声音也可能导致误收竿，建议关闭", "It interferes with bite detection, and other apps' sounds may cause false reels. Turning it off is recommended")}
        >
          <button className="ghost" onClick={() => void api.openSoundSettings()}>
            {t("声音设置", "Sound settings")}
          </button>
        </Note>
      )}
      {reason && status?.pauseReason !== "user" && (
        <Note title={reason.title} hint={reason.hint}>
          {reason.action && (
            <button className="ghost" onClick={() => act(reason.action!.kind)}>
              {reason.action.label}
            </button>
          )}
        </Note>
      )}
      {lastStop && <Note tone="info" title={lastStop} />}

      <div className="btn-row">
        <button className={`primary ${primary.quiet ? "quiet" : ""}`} onClick={primary.onClick} disabled={!win && !running}>
          {primary.label} <kbd>{key}</kbd>
        </button>
        {running && (
          <button className="secondary fit" onClick={() => void api.stop()}>
            <Square size={14} strokeWidth={2} />
            {t("结束", "End")}
          </button>
        )}
      </div>

      <div className="kpis">
        {session ? (
          <>
            <div>
              <b>{session.catches}</b>
              <span>{t("本次条数", "This session")}</span>
            </div>
            <div>
              <b>{clock(session.activeMs)}</b>
              <span>{t("用时", "Time")}</span>
            </div>
            <div>
              <b>{rate ?? "—"}</b>
              <span>{t("条 / 小时", "Fish / hour")}</span>
            </div>
          </>
        ) : (
          <>
            <div>
              <b>{stats?.summary.todayCatches ?? "—"}</b>
              <span>{t("今日条数", "Today")}</span>
            </div>
            <div>
              <b>{stats?.summary.catches ?? "—"}</b>
              <span>{t("累计条数", "All time")}</span>
            </div>
            <div>
              <b>
                {avgBite ? (avgBite / 1000).toFixed(1) : "—"}
                {avgBite ? <small>{t("秒", "s")}</small> : null}
              </b>
              <span>{t("平均上钩用时", "Avg bite")}</span>
            </div>
          </>
        )}
      </div>

      <div className="list">
        {win ? (
          <Item
            icon={Gamepad2}
            title="Minecraft"
            sub={[`${win.w}×${win.h}`, listen ?? (cal ? t("已校准", "calibrated") : t("未校准", "not calibrated"))].join(" · ")}
          >
            {cal && <Signal quality={cal.quality} />}
          </Item>
        ) : (
          <Item
            icon={Gamepad2}
            title={t("未找到 Minecraft", "Minecraft not found")}
            sub={t("请以窗口化或无边框模式运行，或手动选择窗口", "Run it windowed or borderless, or pick it manually")}
            onClick={() => setPicker(true)}
          />
        )}
        <AutoStopItem />
      </div>

      {(running || lines.length > 0) && (
        <Section
          title={t("动态", "Activity")}
          action={
            issues.length > 0 && (
              <button type="button" className="link quiet" onClick={() => setShowIssues(true)}>
                {t(`异常记录 ${issues.length}`, plural(issues.length, "problem", "problems"))}
              </button>
            )
          }
        >
          <div className="feed">
            {lines.slice(0, 12).map((f) => (
              <FeedRow key={`${f.at}-${f.event.kind}`} item={f} />
            ))}
            {lines.length === 0 && <div className="empty">{t("钓获记录和异常情况将显示在此处", "Catches and problems are listed here")}</div>}
          </div>
        </Section>
      )}
      {showIssues && issues.length > 0 && (
        <Sheet title={t("异常记录", "Problems this session")} onClose={() => setShowIssues(false)}>
          <div className="list feed">
            {issues.map((f) => (
              <FeedRow key={`${f.at}-${f.event.kind}`} item={f} />
            ))}
          </div>
          <p className="fine">{t("仅包含本次钓鱼。如频繁出现，请重新校准。", "This session only. If it keeps happening, recalibrate.")}</p>
        </Sheet>
      )}
      {picker && <WindowPicker onClose={() => setPicker(false)} />}
    </>
  );
}
