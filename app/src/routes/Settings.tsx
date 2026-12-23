// 设置：分组列表，低频选项放在「高级」子页。热键、自动停止、更新等状态直接显示在对应的行里。

import { useEffect, useRef, useState } from "react";

import { AutoStopItem } from "../components/AutoStop";
import { Item, NumberField, Section, Select, Sheet, SubPage, Switch, useSubPage, WindowPicker } from "../components/ui";
import { api, openUrl, revealPath, saveDialog } from "../lib/api";
import { t } from "../lib/i18n";
import { useStore } from "../lib/store";
import { modeName } from "../lib/text";
import { checkForUpdate, download } from "../lib/updater";
import type { AppInfo } from "../lib/types";
import { Changelog } from "./Changelog";

const REPO = "https://github.com/fineyh/AutoMoyu";

/** 把 keydown 变成 Tauri 快捷键字符串，比如 "F6"、"Ctrl+Shift+K"。 */
function shortcutFrom(e: KeyboardEvent): string | null {
  const k = e.key;
  if (["Control", "Shift", "Alt", "Meta"].includes(k)) return null;
  let key: string;
  if (/^F\d{1,2}$/.test(k)) key = k;
  else if (e.code.startsWith("Key")) key = e.code.slice(3);
  else if (e.code.startsWith("Digit")) key = e.code.slice(5);
  else if (["Home", "End", "Insert", "PageUp", "PageDown", "Pause", "ScrollLock"].includes(e.code)) key = e.code;
  else return null;
  const mods = [e.ctrlKey && "Ctrl", e.altKey && "Alt", e.shiftKey && "Shift"].filter(Boolean) as string[];
  // 单个字母/数字不带修饰键会影响打字，不允许
  if (mods.length === 0 && key.length === 1) return null;
  return [...mods, key].join("+");
}

function HotkeyField({ value, onChange, label }: { value: string; onChange: (v: string) => Promise<void>; label: string }) {
  const [rec, setRec] = useState(false);
  const change = useRef(onChange);
  change.current = onChange;
  useEffect(() => {
    if (!rec) return;
    // 录制期间放开全局热键，否则按到现有热键会直接开始钓鱼；录完或取消后恢复
    let saved: Promise<void> = Promise.resolve();
    void api.hotkeysSuspend(true);
    const stop = () => setRec(false);
    const h = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") return stop();
      const s = shortcutFrom(e);
      if (!s) return;
      saved = change.current(s);
      stop();
    };
    window.addEventListener("keydown", h, true);
    window.addEventListener("blur", stop);
    return () => {
      window.removeEventListener("keydown", h, true);
      window.removeEventListener("blur", stop);
      void saved.finally(() => api.hotkeysSuspend(false));
    };
  }, [rec]);
  return (
    <button
      type="button"
      className={`kbd ${rec ? "rec" : ""}`}
      aria-label={t(`${label}：${value}，点击后按下新按键`, `${label}: ${value}. Click, then press a new key`)}
      onClick={() => setRec(!rec)}
      onBlur={() => setRec(false)}
    >
      {rec ? t("请按键，Esc 取消", "Press a key, Esc cancels") : value}
    </button>
  );
}

function HotkeyRow({ which, title }: { which: "toggle" | "overlay"; title: string }) {
  const value = useStore((s) => s.settings!.hotkeys[which]);
  const failed = useStore((s) => !!s.status?.hotkeyFailed.includes(s.settings!.hotkeys[which]));
  const patch = useStore((s) => s.patchSettings);
  return (
    <Item title={title} sub={failed ? <span className="warn">{t("已被其他程序占用，请更换按键", "Taken by another app. Choose a different key")}</span> : undefined}>
      <HotkeyField label={title} value={value} onChange={(v) => patch({ hotkeys: { [which]: v } })} />
    </Item>
  );
}

/** 版本行：说明和按钮都跟着更新状态走，在这里就能完成更新。 */
function UpdateItem({ version }: { version: string }) {
  const update = useStore((s) => s.update);
  const running = useStore((s) => !!s.status?.session);
  const toast = useStore((s) => s.showToast);
  const [checking, setChecking] = useState(false);
  const check = async () => {
    setChecking(true);
    const u = await checkForUpdate(true);
    setChecking(false);
    if (u.state === "none") toast(t("已是最新版本", "You're up to date"));
    if (u.state === "error") toast(t(`检查更新失败：${u.message}`, `Update check failed: ${u.message}`));
  };
  const title = `${t("当前版本", "Version")} ${version}`;
  switch (update.state) {
    case "available":
      return (
        <Item title={title} sub={t(`可更新到 ${update.info.version}`, `${update.info.version} is available`)}>
          <button className="primary sm" onClick={() => void download()}>
            {t("下载", "Download")}
          </button>
        </Item>
      );
    case "downloading": {
      const pct = update.progress == null ? "" : ` ${Math.round(update.progress * 100)}%`;
      return <Item title={title} sub={`${t("正在下载", "Downloading")} ${update.info.version}${pct}`} progress={update.progress ?? 0.05} />;
    }
    case "ready":
      return (
        <Item
          title={title}
          sub={running ? t(`${update.info.version} 已下载，结束钓鱼后可更新`, `${update.info.version} is ready; end the session to update`) : t(`${update.info.version} 已下载`, `${update.info.version} is ready`)}
        >
          <button className="primary sm" disabled={running} onClick={() => void api.updateInstall()}>
            {t("重启并更新", "Restart & update")}
          </button>
        </Item>
      );
    default:
      return (
        <Item title={title}>
          <button className="ghost" disabled={checking} onClick={check}>
            {checking ? t("检查中…", "Checking…") : t("检查更新", "Check now")}
          </button>
        </Item>
      );
  }
}

function LiveSignal() {
  const sig = useStore((s) => s.status?.signal);
  if (!sig) return null;
  const sound = sig.audioDb != null ? ` · ${t("声音", "sound")} ${sig.audioDb.toFixed(0)}/${sig.audioGateDb?.toFixed(0) ?? "—"} dB` : "";
  return (
    <Item
      title={t("实时信号", "Live signal")}
      sub={<span className="num">{`${t("与收回状态差异", "to reeled-in")} ${sig.dIn.toFixed(1)} · ${t("与抛出状态差异", "to cast-out")} ${sig.dOut.toFixed(1)}${sound}`}</span>}
    />
  );
}

function Advanced({ info, onBack }: { info: AppInfo | null; onBack: () => void }) {
  const a = useStore((s) => s.settings!.advanced);
  const running = useStore((s) => !!s.status?.session);
  const patch = useStore((s) => s.patchSettings);
  const toast = useStore((s) => s.showToast);
  const [picker, setPicker] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const p = (advanced: Parameters<typeof patch>[0]["advanced"]) => void patch({ advanced });
  const sec = t("秒", "s");

  const exportDiag = async () => {
    const d = new Date();
    const date = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
    const path = await saveDialog(t(`AutoMoyu-诊断-${date}.zip`, `AutoMoyu-diagnostics-${date}.zip`), t("诊断包", "Diagnostics"), ["zip"]);
    if (!path) return;
    try {
      await api.exportDiagnostics(path);
      toast(t("诊断包已导出", "Diagnostics exported"));
      void revealPath(path);
    } catch (e) {
      toast(t(`导出失败：${e}`, `Export failed: ${e}`));
    }
  };

  const label = {
    hold: t("抛竿按住时长", "Click hold time"),
    wait: t("最长等待", "Max wait"),
    focus: t("仅游戏在前台时点击", "Click only when the game is in front"),
    takeover: t("操作时让出控制", "Step aside while you play"),
    idle: t("恢复前等待时间", "Idle time before resuming"),
    debug: t("调试浮层", "Debug overlay"),
  };

  return (
    <SubPage title={t("高级", "Advanced")} onBack={onBack}>
      <Section title={t("操作", "Control")}>
        <Item title={label.takeover} sub={t("检测到键鼠操作时暂停，停止操作后自动继续", "Pauses when you use the mouse or keyboard in game, resumes when you stop")}>
          <Switch label={label.takeover} checked={a.takeover} onChange={(v) => p({ takeover: v })} />
        </Item>
        {a.takeover && (
          <Item title={label.idle}>
            <NumberField label={label.idle} value={a.takeoverIdleS} min={1} max={60} suffix={sec} onCommit={(v) => p({ takeoverIdleS: v })} />
          </Item>
        )}
        <Item title={label.focus} sub={t("建议保持开启，避免误点其他窗口", "Keep this on so clicks never land in other windows")}>
          <Switch label={label.focus} checked={a.focusGuard} onChange={(v) => p({ focusGuard: v })} />
        </Item>
        <Item title={label.wait} sub={t("超过该时间未上钩时，收竿并重新抛竿", "Reel in and recast if nothing bites for this long")}>
          <NumberField label={label.wait} value={a.maxWaitS} min={10} max={600} suffix={sec} onCommit={(v) => p({ maxWaitS: v })} />
        </Item>
        <Item title={label.hold} sub={t("鼠标右键从按下到松开的时间", "Right button down to up")}>
          <NumberField label={label.hold} value={a.clickHoldMs} min={30} max={500} suffix={t("毫秒", "ms")} onCommit={(v) => p({ clickHoldMs: v })} />
        </Item>
      </Section>
      <Section title={t("识别", "Detection")}>
        <Item
          title={t("游戏窗口", "Game window")}
          sub={a.window ? `${a.window.title} · ${a.window.process}` : t("自动识别", "Automatic")}
          onClick={() => setPicker(true)}
        />
        <Item title={label.debug} sub={t("在游戏画面上标示识别区域", "Outlines the detection area over the game")}>
          <Switch label={label.debug} checked={a.debugOverlay} onChange={(v) => p({ debugOverlay: v })} />
        </Item>
        <LiveSignal />
        <Item title={t("重置校准", "Reset calibration")} sub={t("删除所有窗口尺寸的校准结果", "Deletes calibration for every window size")}>
          <button className="ghost danger" disabled={running} onClick={() => setConfirm(true)}>
            {t("重置", "Reset")}
          </button>
        </Item>
      </Section>
      <Section title={t("诊断", "Diagnostics")}>
        <Item title={t("导出诊断包", "Export diagnostics")} sub={t("包含日志、校准截图和系统信息，反馈问题时附上", "Logs, calibration images and system info to attach to a bug report")}>
          <button className="ghost" onClick={exportDiag}>
            {t("导出", "Export")}
          </button>
        </Item>
        <Item title={t("打开数据目录", "Open data folder")} onClick={() => info && void revealPath(info.dataDir)} />
      </Section>
      {picker && <WindowPicker onClose={() => setPicker(false)} />}
      {confirm && (
        <Sheet title={t("重置校准？", "Reset calibration?")} onClose={() => setConfirm(false)}>
          <p className="fine">
            {t("将删除所有窗口尺寸的校准结果，下次开始前需要重新校准，约 10 秒。", "Calibration for every window size will be deleted. You'll need to calibrate again before the next start, which takes about 10 s.")}
          </p>
          <div className="btn-row">
            <button className="secondary" onClick={() => setConfirm(false)}>
              {t("取消", "Cancel")}
            </button>
            <button
              className="secondary danger"
              onClick={() => {
                void api.calReset();
                setConfirm(false);
                toast(t("校准已重置", "Calibration reset"));
              }}
            >
              {t("重置", "Reset")}
            </button>
          </div>
        </Sheet>
      )}
    </SubPage>
  );
}

export function Settings() {
  const s = useStore((st) => st.settings);
  const cal = useStore((st) => st.status?.calibration);
  const win = useStore((st) => st.status?.window);
  const patch = useStore((st) => st.patchSettings);
  const { page, open, close } = useSubPage<"advanced" | "changelog">();
  const [info, setInfo] = useState<AppInfo | null>(null);
  useEffect(() => {
    api.appInfo().then(setInfo);
  }, []);
  if (!s) return null;
  if (page === "advanced") return <Advanced info={info} onBack={close} />;
  if (page === "changelog") return <Changelog version={info?.version ?? ""} onBack={close} />;
  const p = (x: Parameters<typeof patch>[0]) => void patch(x);
  const toggle = (label: string, checked: boolean, onChange: (v: boolean) => void, sub?: string) => (
    <Item title={label} sub={sub}>
      <Switch label={label} checked={checked} onChange={onChange} />
    </Item>
  );

  const report = () => {
    // 字段 id 对应 .github/ISSUE_TEMPLATE/bug_report.yml
    const q = new URLSearchParams({
      template: "bug_report.yml",
      title: t("[反馈] ", "[Bug] "),
      version: info?.version ?? "",
      mode: modeName(s.mode),
      window: win ? `${win.w}x${win.h}` : t("未找到", "not found"),
    });
    void openUrl(`${REPO}/issues/new?${q}`);
  };

  return (
    <div className="page">
      <Section title={t("钓鱼", "Fishing")}>
        <AutoStopItem plain />
        {s.mode === "full" && (
          <Item title={t("咬钩灵敏度", "Bite sensitivity")} sub={t("经常漏收竿时调高，经常误收竿时调低", "Raise it if bites are missed, lower it for false reels")}>
            <Select
              label={t("咬钩灵敏度", "Bite sensitivity")}
              value={s.advanced.biteSensitivity}
              onChange={(v) => p({ advanced: { biteSensitivity: v } })}
              options={[
                { value: "low", label: t("低", "Low") },
                { value: "normal", label: t("标准", "Normal") },
                { value: "high", label: t("高", "High") },
              ]}
            />
          </Item>
        )}
        <Item
          title={t("重新校准", "Recalibrate")}
          sub={cal ? t(`已校准 ${cal.w}×${cal.h}`, `Calibrated for ${cal.w}×${cal.h}`) : t("当前窗口尺寸尚未校准", "This window size isn't calibrated yet")}
          onClick={() => void api.calOpen()}
        />
      </Section>

      <Section title={t("热键", "Hotkeys")}>
        <HotkeyRow which="toggle" title={t("开始 / 暂停", "Start / pause")} />
        <HotkeyRow which="overlay" title={t("显示 / 隐藏浮层", "Show / hide overlay")} />
      </Section>

      <Section title={t("界面", "Interface")}>
        <Item title={t("主题", "Theme")}>
          <Select
            label={t("主题", "Theme")}
            value={s.ui.theme}
            onChange={(v) => p({ ui: { theme: v } })}
            options={[
              { value: "system", label: t("跟随系统", "System") },
              { value: "dark", label: t("深色", "Dark") },
              { value: "light", label: t("浅色", "Light") },
            ]}
          />
        </Item>
        <Item title={t("语言", "Language")}>
          <Select
            label="语言 / Language"
            value={s.ui.language}
            onChange={(v) => p({ ui: { language: v } })}
            options={[
              { value: "auto", label: t("跟随系统", "System") },
              { value: "zh", label: "中文" },
              { value: "en", label: "English" },
            ]}
          />
        </Item>
        {toggle(t("游戏内浮层", "In-game overlay"), s.ui.overlay, (v) => p({ ui: { overlay: v } }), t("在游戏左上角显示状态，不影响识别", "Shows status at the game's top left; doesn't affect detection"))}
        {toggle(t("关闭窗口时最小化到托盘", "Close to tray"), s.ui.closeToTray, (v) => p({ ui: { closeToTray: v } }))}
      </Section>

      <Section title={t("提醒", "Alerts")}>
        {toggle(t("停止时通知", "When fishing stops"), s.notify.onStop, (v) => p({ notify: { onStop: v } }), t("自动停止或游戏关闭", "Auto stop, or the game closed"))}
        {toggle(t("出现异常时通知", "When something goes wrong"), s.notify.onError, (v) => p({ notify: { onError: v } }), t("抛竿失败或无法识别鱼竿", "Cast failed, or rod not recognised"))}
        {toggle(t("钓获时播放提示音", "Sound on catch"), s.ui.catchSound, (v) => p({ ui: { catchSound: v } }))}
      </Section>

      <Section title={t("更新", "Updates")}>
        <UpdateItem version={info?.version ?? ""} />
        {toggle(t("自动检查更新", "Check automatically"), s.update.auto, (v) => p({ update: { auto: v } }))}
        <Item title={t("更新通道", "Channel")} sub={t("测试版更新更早，但可能不够稳定", "Beta gets updates sooner but may be less stable")}>
          <Select
            label={t("更新通道", "Channel")}
            value={s.update.channel}
            onChange={(v) => p({ update: { channel: v } })}
            options={[
              { value: "stable", label: t("稳定版", "Stable") },
              { value: "beta", label: t("测试版", "Beta") },
            ]}
          />
        </Item>
        <Item title={t("更新日志", "Release notes")} onClick={() => open("changelog")} />
      </Section>

      <Section title={t("其他", "More")}>
        <Item title={t("高级", "Advanced")} sub={t("操作参数、游戏窗口、诊断", "Control details, game window, diagnostics")} onClick={() => open("advanced")} />
        <Item title={t("反馈问题", "Report a problem")} sub={t("在 GitHub 上提交，自动填写版本信息", "Opens GitHub with your version filled in")} onClick={report} />
        <Item title={t("项目主页", "Project page")} sub="GitHub · MIT License" onClick={() => void openUrl(REPO)} />
      </Section>
      <p className="fine">
        {t(
          "AutoMoyu 仅向游戏窗口模拟鼠标右键点击，不读写游戏内存，不修改游戏文件。挂机钓鱼可能违反部分服务器的规则，使用前请先确认。本项目与 Mojang、Microsoft 无关。",
          "AutoMoyu only simulates right-clicks in the game window. It doesn't read or write game memory or change game files. AFK fishing may break some servers' rules, so check first. Not affiliated with Mojang or Microsoft.",
        )}
      </p>
    </div>
  );
}
