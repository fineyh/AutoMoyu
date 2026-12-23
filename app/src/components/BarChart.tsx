// 单序列柱状图：细柱、圆角数据端贴基线、网格退后；按实际宽度画，拉宽窗口时文字不会跟着放大。
// 只给最高和最后一根标数，其余靠悬停、方向键和表格视图。

import { useLayoutEffect, useRef, useState } from "react";

export interface Bar {
  key: string;
  label: string;
  value: number;
  /** 提示里的完整说明，比如 "7 月 9 日" */
  title?: string;
}

/** 刻度上限：条数都是整数，中间那格也要是整数。 */
function niceMax(v: number) {
  if (v <= 4) return 4;
  const p = 10 ** Math.floor(Math.log10(v));
  const n = [1, 1.2, 1.6, 2, 3, 4, 5, 6, 8, 10].map((m) => Math.round(m * p)).find((m) => m >= v && m % 2 === 0);
  return n ?? 10 * p;
}

/** 顶部两角圆、底部平的柱子。 */
function barPath(x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
}

export function BarChart({ bars, unit, ariaLabel, showTable, axis }: { bars: Bar[]; unit: string; ariaLabel: string; showTable: boolean; axis?: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const [W, setW] = useState(316);
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => el.clientWidth && setW(el.clientWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [showTable]);

  if (showTable) {
    return (
      <table className="tbl">
        <tbody>
          {bars.map((b) => (
            <tr key={b.key}>
              <td>{b.title ?? b.label}</td>
              <td>
                {b.value} {unit}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  }

  const max = niceMax(Math.max(0, ...bars.map((b) => b.value)));
  const H = 148;
  const left = String(max).length * 7 + 8;
  const top = 18;
  const bottom = 22;
  const plotW = W - left;
  const plotH = H - top - bottom;
  const slot = plotW / Math.max(1, bars.length);
  const bw = Math.min(28, Math.max(3, slot * 0.64));
  const last = bars.length - 1;
  const maxIdx = bars.reduce((m, b, i) => (b.value > bars[m].value ? i : m), 0);
  const y = (v: number) => top + plotH - (v / max) * plotH;
  // 从最后一根（今天）往前隔着标，保证今天一定有标签
  const every = Math.ceil(bars.length / 7);
  // 柱子太密时，最后一根的标数会压到旁边的柱子，只留最高的
  const labelLast = slot > 30;
  const h = hover !== null ? bars[hover] : null;
  const move = (d: number) => setHover((x) => Math.min(last, Math.max(0, (x ?? (d > 0 ? -1 : bars.length)) + d)));

  return (
    <div className="relative" ref={box}>
      <svg
        className="chart"
        width={W}
        height={H}
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={ariaLabel}
        tabIndex={0}
        onPointerLeave={() => setHover(null)}
        onBlur={() => setHover(null)}
        onKeyDown={(e) => {
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
          e.preventDefault();
          move(e.key === "ArrowRight" ? 1 : -1);
        }}
      >
        {[0, max / 2, max].map((v) => (
          <g key={v}>
            <line className="grid" x1={left} x2={W} y1={y(v)} y2={y(v)} strokeDasharray={v === 0 ? undefined : "2 3"} />
            <text x={left - 8} y={y(v) + 4} textAnchor="end">
              {v}
            </text>
          </g>
        ))}
        {bars.map((b, i) => {
          const cx = left + slot * i + slot / 2;
          const bh = b.value > 0 ? Math.max(2, (b.value / max) * plotH) : 0;
          return (
            <g key={b.key} onPointerEnter={() => setHover(i)}>
              {/* 命中区比柱子大：整列 */}
              <rect x={left + slot * i} y={0} width={slot} height={H} fill="transparent" />
              {bh > 0 && <path className="bar" d={barPath(cx - bw / 2, y(0) - bh, bw, bh, 3)} opacity={hover === null || hover === i ? 1 : 0.5} />}
              {b.value > 0 && hover === null && (i === maxIdx || (i === last && labelLast)) && (
                <text className="val" x={Math.min(cx, W - 10)} y={y(0) - bh - 5} textAnchor="middle">
                  {b.value}
                </text>
              )}
              {(last - i) % every === 0 && (
                <text x={Math.min(cx, W - 14)} y={H - 5} textAnchor="middle">
                  {b.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      {axis && <div className="axis">{axis}</div>}
      {h && hover !== null && (
        <div className="tip" style={{ left: Math.min(W - 56, Math.max(56, left + slot * hover + slot / 2)) }}>
          <b className="num">
            {h.value} {unit}
          </b>
          <span>{h.title ?? h.label}</span>
        </div>
      )}
    </div>
  );
}
