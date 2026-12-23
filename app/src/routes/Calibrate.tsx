// 校准向导：找到游戏 → 准备 → 自动试抛 → 完成。
// 在游戏里按热键开始；程序自己抛两轮竿，挑出最好认的小框，阈值由数据算出。

import { useState } from "react";

import { Check, ChevronRight, Fish, Loader, Waves } from "lucide-react";

import { Item, Note, Signal, WindowPicker } from "../components/ui";
import { api } from "../lib/api";
import { t } from "../lib/i18n";
import { sceneUrl } from "../lib/scene";
import { useStore } from "../lib/store";
import { modeName } from "../lib/text";
import type { CalRunView, Mode, RelRect, Source } from "../lib/types";

const sourceName = (s: Source) => (s === "hand" ? t("手持鱼竿", "the rod in hand") : t("快捷栏", "the hotbar"));

const pct = (n: number) => `${n * 100}%`;

/** 预览图就是整个游戏窗口，比例坐标直接叠上去。 */
const place = (r: RelRect) => ({ left: pct(r.x), top: pct(r.y), width: pct(r.w), height: pct(r.h) });

/** 选中的区域实际只有几个像素宽，按原大小画几乎看不见：以它为中心画，配合 .pin 的最小尺寸。 */
const around = (r: RelRect) => ({ ...place(r), left: pct(r.x + r.w / 2), top: pct(r.y + r.h / 2) });

function Preview({ c, chosen, aspect }: { c: CalRunView; chosen?: RelRect | null; aspect: number }) {
  if (!c.preview) {
    return (
      <div className="prev">
        <img
          className="demo"
          style={{ aspectRatio: aspect }}
          src={sceneUrl}
          alt={t("示意图：手持鱼竿，准星对准水面", "Illustration: holding a fishing rod, crosshair on the water")}
        />
        <span className="tag">{t("示意图", "Example")}</span>
      </div>
    );
  }
  return (
    <div className="prev">
      <img src={c.preview} alt={t("游戏画面", "Game view")} />
      {chosen ? (
        <div className="roi chosen pin" style={around(chosen)}>
          <span>{t("识别区域", "Detection area")}</span>
        </div>
      ) : (
        c.candidates.map(([s, r]) => (
          <div key={s} className="roi" style={place(r)}>
            <span>{s === "hand" ? t("搜索范围：手持鱼竿", "Search area: rod") : t("搜索范围：快捷栏", "Search area: hotbar")}</span>
          </div>
        ))
      )}
    </div>
  );
}

/** 选钓法：首次运行必须先选，之后可在准备页更换。 */
function ModeChooser({ first, onPicked, onCancel }: { first: boolean; onPicked: () => void; onCancel: () => void }) {
  const patch = useStore((s) => s.patchSettings);
  const pick = (mode: Mode) => void patch({ mode }).then(onPicked);
  const item = (m: Mode, Icon: typeof Fish, desc: string) => (
    <button className="choice" onClick={() => pick(m)}>
      <Icon size={22} strokeWidth={1.75} />
      <div>
        <b>{modeName(m)}</b>
        <small>{desc}</small>
      </div>
      <ChevronRight size={16} className="chev" />
    </button>
  );
  return (
    <>
      <div className="wz">
        <b>{t("选择钓鱼模式", "Choose a fishing mode")}</b>
      </div>
      {item("full", Waves, t("无需钓鱼机，可在任意水域使用。检测到咬钩后自动收竿并重新抛竿", "No fish farm needed; works at any water. Reels in when a bite is detected, then recasts"))}
      {item("rodOnly", Fish, t("配合半自动钓鱼机使用。由钓鱼机完成收竿，AutoMoyu 负责重新抛竿", "For use with a semi-auto fish farm. The farm reels in and AutoMoyu recasts"))}
      <p className="fine">{t("之后可在首页随时更改。", "You can change this on the Home tab at any time.")}</p>
      <button className="secondary" onClick={onCancel}>
        {first ? t("稍后再说", "Not now") : t("取消", "Cancel")}
      </button>
    </>
  );
}

/** 采集进度的一行：够数了打勾，正在采的转圈。 */
function Frames({ title, n, need, active }: { title: string; n: number; need: number; active: boolean }) {
  const ok = n >= need;
  return (
    <Item title={title} progress={Math.min(1, n / need)}>
      <span className="qty num">{t(`${n} 帧`, `${n}`)}</span>
      {ok ? <Check size={16} className="okc" /> : <Loader size={16} className={active ? "spin" : "dim"} />}
    </Item>
  );
}

export function Calibrate() {
  const status = useStore((s) => s.status);
  const settings = useStore((s) => s.settings);
  const [picker, setPicker] = useState(false);
  const [changing, setChanging] = useState(false);
  const c = status?.calib;
  if (!c) return null;
  const key = settings?.hotkeys.toggle ?? "F6";
  const win = status?.window;
  const stepIdx = !win ? 0 : c.step === "prepare" || c.step === "failed" ? 1 : c.step === "done" ? 4 : 2;
  const labels = [t("找到游戏", "Game"), t("准备", "Ready"), t("自动试抛", "Test casts"), t("完成", "Done")];
  const cancel = () => void api.calCancel();
  const aspect = win ? win.w / win.h : 16 / 9;
  const cancelLabel = t("取消", "Cancel");
  const preparing = c.step === "prepare" || c.step === "failed";

  if (settings && (!settings.modeChosen || (changing && preparing))) {
    return <ModeChooser first={!settings.modeChosen} onPicked={() => setChanging(false)} onCancel={changing ? () => setChanging(false) : cancel} />;
  }

  return (
    <>
      <div className="wz">
        <b>{t("校准", "Calibration")}</b>
        <span>
          {c.step === "sampling" || c.step === "countdown"
            ? t("约 10 秒 · 请勿移动鼠标", "About 10 s · do not move the mouse")
            : t("约 10 秒", "About 10 s")}
        </span>
      </div>
      <ol className="steps" aria-label={t("校准步骤", "Calibration steps")}>
        {labels.map((l, i) => (
          <li
            key={l}
            className={i < stepIdx ? "done" : i === stepIdx ? "cur" : ""}
            aria-current={i === stepIdx ? "step" : undefined}
          >
            <span>{l}</span>
          </li>
        ))}
      </ol>

      {!win && (
        <>
          <div className="card">
            <b>{t("未找到 Minecraft", "Minecraft not found")}</b>
            <ul className="tips">
              <li>
                <i>1</i>
                <span>{t("启动 Minecraft 基岩版并进入世界", "Open Minecraft Bedrock Edition and load a world")}</span>
              </li>
              <li>
                <i>2</i>
                <span>{t("将游戏设为窗口化或无边框模式，独占全屏模式无法识别", "Switch the game to windowed or borderless; exclusive fullscreen can't be captured")}</span>
              </li>
              <li>
                <i>3</i>
                <span>{t("找到游戏后会自动进入下一步", "This moves on by itself once the game is found")}</span>
              </li>
            </ul>
          </div>
          <div className="btn-row">
            <button className="secondary" onClick={cancel}>
              {cancelLabel}
            </button>
            <button className="secondary" onClick={() => setPicker(true)}>
              {t("手动选择窗口", "Pick window")}
            </button>
          </div>
        </>
      )}

      {win && (c.step === "prepare" || c.step === "failed") && (
        <>
          <Preview c={c} aspect={aspect} />
          {c.step === "failed" && c.error && (
            <Note title={t("校准失败", "Calibration failed")} hint={c.error} />
          )}
          <div className="card">
            <div className="card-h">
              <b>{t("开始前确认", "Before you start")}</b>
              {status && !status.session && (
                <span>
                  {modeName(status.mode)} ·{" "}
                  <button className="link" onClick={() => setChanging(true)}>
                    {t("更换", "Change")}
                  </button>
                </span>
              )}
            </div>
            <ul className="tips">
              <li>
                <i>1</i>
                <span>{t("手持鱼竿，且鱼线已收回", "Hold a fishing rod with the line reeled in")}</span>
              </li>
              <li>
                <i>2</i>
                <span>
                  {status?.mode === "full"
                    ? t("准星对准水面", "Aim the crosshair at water")
                    : t("站在钓鱼机的指定位置，准星对准水面", "Stand at your fish farm spot, aiming at the water")}
                </span>
              </li>
              <li>
                <i>3</i>
                <span>
                  {t("切回游戏按 ", "Switch to the game and press ")}
                  <span className="keycap">{key}</span>
                  {t(" 后，程序自动抛竿两次", "; AutoMoyu casts twice by itself")}
                </span>
              </li>
            </ul>
          </div>
          {status?.mode === "full" && (
            <p className="fine">
              {t(
                "野钓模式依靠声音检测咬钩，请勿将游戏的「音效」音量调为 0；游戏音乐可以关闭。",
                "Open water mode reels in on the bite splash, so keep the game's sound effects volume above 0. Music can be off.",
              )}
            </p>
          )}
          <button className="primary" onClick={() => void api.calStart()}>
            {t("切换到游戏并开始", "Switch to game & start")} <kbd>{key}</kbd>
          </button>
          <button className="secondary" onClick={cancel}>
            {cancelLabel}
          </button>
        </>
      )}

      {c.step === "countdown" && (
        <>
          <Preview c={c} aspect={aspect} />
          <div className="big-count num" aria-live="assertive">
            {c.countdown ?? ""}
          </div>
          <p className="fine c">
            {t("即将开始，请勿移动鼠标", "Starting now. Do not move the mouse")}
          </p>
          <button className="secondary" onClick={cancel}>
            {cancelLabel} <span className="keycap">{key}</span>
          </button>
        </>
      )}

      {(c.step === "sampling" || c.step === "analyzing") && (
        <>
          <Preview c={c} aspect={aspect} />
          <div className="prog">
            <div className="bar">
              <i style={{ width: `${Math.round(c.progress * 100)}%` }} />
            </div>
            <div className="cap">
              <span>
                {c.step === "analyzing"
                  ? t("正在选择识别区域…", "Selecting the detection area…")
                  : `${t(`第 ${c.round} 轮`, `Round ${c.round}`)} · ${
                      c.sampling === "out"
                        ? t("采集抛出画面", "capturing cast-out frames")
                        : c.sampling === "in"
                          ? t("采集收回画面", "capturing reeled-in frames")
                          : t("抛竿中", "casting")
                    }`}
              </span>
              <span className="num">{Math.round(c.progress * 100)}%</span>
            </div>
          </div>
          <div className="list">
            <Frames title={t("收回时的画面", "Reeled-in frames")} n={c.framesIn} need={30} active={c.sampling === "in"} />
            <Frames title={t("抛出时的画面", "Cast-out frames")} n={c.framesOut} need={20} active={c.sampling === "out"} />
          </div>
          <button className="secondary" onClick={cancel}>
            {cancelLabel}
          </button>
        </>
      )}

      {c.step === "done" && c.result && (
        <>
          <Preview c={c} chosen={c.result.rel} aspect={aspect} />
          <div className="list">
            <Item
              title={t("校准完成", "Calibrated")}
              sub={`${c.result.w}×${c.result.h} · ${t("识别", "watching ")}${sourceName(c.result.source)}`}
            >
              <Signal quality={c.result.quality} />
            </Item>
          </div>
          {c.result.quality === "poor" && (
            <Note
              title={t("信号较弱，建议重新校准", "Weak signal. Recalibration recommended")}
              hint={t(
                "请确认上图中的识别框位于鱼竿上，关闭游戏的「视角摇晃」，远离会移动的方块，校准期间请勿移动鼠标",
                "Check that the box above sits on the rod, turn off View Bobbing, stay away from moving blocks and keep the mouse still",
              )}
            />
          )}
          <button className="primary" onClick={() => void api.hotkey()}>
            {status?.session ? t("继续钓鱼", "Resume fishing") : t("开始钓鱼", "Start fishing")} <kbd>{key}</kbd>
          </button>
          <div className="btn-row">
            <button className="secondary" onClick={() => void api.calStart()}>
              {t("重新校准", "Calibrate again")}
            </button>
            <button className="secondary" onClick={cancel}>
              {t("完成", "Done")}
            </button>
          </div>
        </>
      )}
      {picker && <WindowPicker onClose={() => setPicker(false)} />}
    </>
  );
}
