// 主视觉：像素水面和浮漂，白天/夜晚跟着主题走。动画就是状态：等待时轻晃，咬钩时下沉溅水，钓到时冒 +1。
// 场景按 116×54 格画，默认窗口宽度下一格正好 3px，和应用图标的像素一样大。

import { useEffect, useState } from "react";

import { t } from "../lib/i18n";
import { useStore } from "../lib/store";
import { clock, fish, phaseText, secs } from "../lib/text";
import type { Phase } from "../lib/types";
import { BobberPixels } from "./ui";

const scene: Record<Phase, string> = {
  idle: "idle",
  starting: "idle",
  casting: "cast",
  waiting: "wait",
  reeling: "bite",
  caught: "catch",
  paused: "paused",
};

type Px = [x: number, y: number, w: number, h: number];
const px = (list: Px[], fill: string) => list.map(([x, y, w, h], i) => <rect key={i} x={x} y={y} width={w} height={h} fill={fill} />);

// 左上角留给状态文字（英文最长到第 75 格），星星不放那里
const STARS: Px[] = [[78, 4, 1, 1], [84, 13, 1, 1], [91, 5, 1, 1], [58, 19, 1, 1], [113, 21, 1, 1], [28, 23, 1, 1], [94, 18, 1, 1]];
const STARS_2: Px[] = [[72, 21, 1, 1], [80, 9, 1, 1], [96, 11, 1, 1], [111, 4, 1, 1], [43, 21, 1, 1]];
const CLOUD: Px[] = [[62, 10, 12, 2], [64, 8, 7, 2], [59, 12, 18, 2], [84, 18, 9, 1], [82, 19, 14, 2]];
const HILL_FAR: Px[] = [[0, 28, 30, 3], [6, 26, 16, 2], [44, 29, 34, 2], [52, 27, 14, 2], [90, 28, 26, 3], [98, 26, 18, 2]];
const HILL: Px[] = [[0, 29, 14, 2], [0, 27, 7, 2], [102, 29, 14, 2], [108, 27, 8, 2]];
const FOAM_A: Px[] = [[8, 36, 9, 1], [36, 34, 6, 1], [58, 40, 8, 1], [98, 38, 7, 1], [22, 45, 11, 1]];
const FOAM_B: Px[] = [[14, 40, 5, 1], [46, 46, 10, 1], [70, 50, 9, 1], [104, 47, 8, 1], [30, 51, 7, 1], [92, 43, 4, 1]];

export function Hero() {
  const status = useStore((s) => s.status);
  const key = useStore((s) => s.settings?.hotkeys.toggle ?? "F6");
  const pulse = useStore((s) => s.catchPulse);
  const [plusKey, setPlusKey] = useState(0);
  useEffect(() => {
    if (pulse > 0) setPlusKey(pulse);
  }, [pulse]);

  const phase = status?.phase ?? "idle";
  const s = status?.session;
  let sub = "";
  if (phase === "waiting" && s?.outForMs != null) sub = secs(s.outForMs);
  else if (phase === "paused" && s) sub = `${clock(s.activeMs)} · ${t("本次 ", "")}${fish(s.catches)}`;
  else if (phase === "idle")
    sub = !status?.window
      ? t("等待游戏启动", "Waiting for the game")
      : status.calibration
        ? t(`在游戏中按 ${key} 开始`, `Press ${key} in game to start`)
        : t("需要先完成校准，约 10 秒", "Calibration required, about 10 s");

  return (
    <div className="hero" data-phase={scene[phase]}>
      <svg viewBox="0 0 116 54" shapeRendering="crispEdges" aria-hidden="true">
        <rect width="116" height="10" fill="var(--sky-1)" />
        <rect y="10" width="116" height="8" fill="var(--sky-2)" />
        <rect y="18" width="116" height="7" fill="var(--sky-3)" />
        <rect y="25" width="116" height="6" fill="var(--sky-4)" />
        <g className="night">
          {px(STARS, "#dfe7fb")}
          <g className="twinkle">{px(STARS_2, "#b9c8ee")}</g>
        </g>
        <g className="day cloud">{px(CLOUD, "#eaf3ff")}</g>
        {/* 月亮 / 太阳 */}
        {px([[101, 6, 6, 10], [99, 8, 10, 6], [100, 7, 8, 8]], "var(--orb)")}
        {px([[102, 9, 2, 2], [105, 12, 1, 1], [104, 7, 1, 1]], "var(--orb-2)")}
        {px(HILL_FAR, "var(--hill-2)")}
        {px(HILL, "var(--hill)")}
        <rect y="31" width="116" height="6" fill="var(--sea-1)" />
        <rect y="37" width="116" height="8" fill="var(--sea-2)" />
        <rect y="45" width="116" height="9" fill="var(--sea-3)" />
        <g className="drift">
          {px([[99, 32, 10, 1], [101, 34, 6, 1], [100, 36, 7, 1], [102, 40, 4, 1]], "var(--glint)")}
          {px(FOAM_A, "var(--foam)")}
        </g>
        <g className="drift b">{px(FOAM_B, "var(--foam)")}</g>
        <path className="line" d="M116 0 Q98 26 82 33" fill="none" stroke="#fff" strokeWidth="0.5" shapeRendering="auto" />
        <g className="ring">{px([[76, 42, 12, 1], [74, 41, 2, 1], [88, 41, 2, 1]], "var(--glint)")}</g>
        <ellipse className="ripple" cx="82" cy="42" rx="9" ry="2.4" fill="none" stroke="#fff" strokeWidth="0.8" shapeRendering="auto" />
        <g className="bob">
          <g transform="translate(78 33)">
            <BobberPixels />
          </g>
        </g>
      </svg>
      <div className="st">
        {/* 只朗读状态变化；秒数每 0.25 秒变一次，读出来是噪音 */}
        <span className="ph" role="status">
          <i />
          {phaseText(phase)}
        </span>
        {sub && <span className="t num">{sub}</span>}
      </div>
      <span key={plusKey} className={`plus ${plusKey ? "go" : ""}`} aria-hidden="true">
        +1
      </span>
    </div>
  );
}
