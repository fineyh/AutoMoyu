// 小组件：浮漂图标、列表行、开关、分段、下拉、数字框、提示条、底部弹层、窗口选择。

import * as RS from "@radix-ui/react-select";
import { AlertTriangle, ChevronDown, ChevronLeft, ChevronRight, Info, X, type LucideIcon } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";

import { api } from "../lib/api";
import { t } from "../lib/i18n";
import { useStore } from "../lib/store";
import { qualityText } from "../lib/text";
import type { GameWindow, Quality } from "../lib/types";

/** 8×10 像素浮漂（和应用图标同一张）。 */
export function BobberPixels() {
  return (
    <>
      <rect x="3" y="0" width="2" height="1" fill="#3A2A1A" />
      <rect x="2" y="1" width="4" height="3" fill="#D42A2A" />
      <rect x="3" y="1" width="1" height="1" fill="#FF7A6E" />
      <rect x="2" y="4" width="4" height="2" fill="#F4F4F4" />
      <rect x="5" y="4" width="1" height="2" fill="#D5DCE6" />
      <rect x="2" y="6" width="4" height="1" fill="#C8D6F2" />
      <rect x="3" y="7" width="2" height="1" fill="#A9C0EC" />
    </>
  );
}

export function Bobber({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 8 10" shapeRendering="crispEdges" className={className} aria-hidden="true">
      <BobberPixels />
    </svg>
  );
}

/** 带小标题的一组列表行。 */
export function Section({ title, action, children }: { title?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="sec" aria-label={title}>
      {title && (
        <div className="sec-h">
          <span>{title}</span>
          {action}
        </div>
      )}
      <div className="list">{children}</div>
    </section>
  );
}

/** 子页（高级、更新日志、全部场次）：打开时回到顶部，返回时回到原来的位置。 */
export function useSubPage<T extends string>() {
  const [page, setPage] = useState<T | null>(null);
  const at = useRef(0);
  const body = () => document.querySelector(".body");
  useLayoutEffect(() => {
    body()?.scrollTo(0, page ? 0 : at.current);
  }, [page]);
  return {
    page,
    open: (p: T) => {
      at.current = body()?.scrollTop ?? 0;
      setPage(p);
    },
    close: () => setPage(null),
  };
}

export function SubPage({ title, onBack, children }: { title: string; onBack: () => void; children: ReactNode }) {
  const back = useRef<HTMLButtonElement>(null);
  useEffect(() => back.current?.focus({ preventScroll: true }), []);
  return (
    <div className="page">
      <div className="back">
        <button ref={back} className="icon-btn" aria-label={t("返回", "Back")} onClick={onBack}>
          <ChevronLeft size={18} />
        </button>
        <b>{title}</b>
      </div>
      {children}
    </div>
  );
}

/** 列表行：图标 · 标题/说明 · 右侧控件。给了 onClick 就整行可点，右侧自动带箭头。 */
export function Item({ icon: Icon, title, sub, onClick, children, progress }: {
  icon?: LucideIcon;
  title: ReactNode;
  sub?: ReactNode;
  onClick?: () => void;
  children?: ReactNode;
  progress?: number | null;
}) {
  const inner = (
    <>
      {Icon && <Icon className="ic" size={18} strokeWidth={1.75} />}
      <span className="lbl">
        <span>{title}</span>
        {sub && <small>{sub}</small>}
      </span>
      {children}
      {onClick && <ChevronRight className="chev" size={16} />}
      {progress != null && (
        <span className="track">
          <i style={{ width: `${Math.min(100, Math.max(0, progress * 100))}%` }} />
        </span>
      )}
    </>
  );
  return onClick ? (
    <button type="button" className="item" onClick={onClick}>
      {inner}
    </button>
  ) : (
    <div className="item">{inner}</div>
  );
}

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      className="sw"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    />
  );
}

export function Segmented<T extends string | number>({ value, options, onChange, label, size, disabled }: {
  value: T | undefined;
  options: { value: T; label: string; sub?: string }[];
  onChange: (v: T) => void;
  label: string;
  size?: "big" | "mini";
  disabled?: boolean;
}) {
  return (
    <div className={`seg ${size ?? ""}`} role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={value === o.value} disabled={disabled} onClick={() => onChange(o.value)}>
          {o.label}
          {o.sub && <small>{o.sub}</small>}
        </button>
      ))}
    </div>
  );
}

export function Select<T extends string>({ value, options, onChange, label, disabled }: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <RS.Root value={value} onValueChange={(v) => onChange(v as T)} disabled={disabled}>
      <RS.Trigger className="sel-trigger" aria-label={label}>
        <RS.Value />
        <RS.Icon>
          <ChevronDown size={14} className="muted" />
        </RS.Icon>
      </RS.Trigger>
      <RS.Portal>
        <RS.Content className="sel-content" position="popper" sideOffset={4} align="end">
          <RS.Viewport>
            {options.map((o) => (
              <RS.Item key={o.value} value={o.value} className="sel-item">
                <RS.ItemText>{o.label}</RS.ItemText>
              </RS.Item>
            ))}
          </RS.Viewport>
        </RS.Content>
      </RS.Portal>
    </RS.Root>
  );
}

/** 带单位的整数框。清空或乱填恢复原值，超出范围夹到边界。 */
export function NumberField({ value, min, max, onCommit, suffix, label }: {
  value: number;
  min: number;
  max: number;
  onCommit: (v: number) => void;
  suffix: string;
  label: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    const n = draft.trim() === "" ? NaN : Math.round(Number(draft));
    setDraft(null); // 之后一律显示真实值
    if (!Number.isFinite(n)) return;
    const v = Math.min(max, Math.max(min, n));
    if (v !== value) onCommit(v);
  };
  return (
    <label className="field">
      <input
        inputMode="numeric"
        aria-label={`${label} (${min}–${max} ${suffix})`}
        value={draft ?? String(value)}
        onFocus={(e) => e.target.select()}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
      />
      {suffix}
    </label>
  );
}

/** 信号强度：三格 + 文字，颜色不是唯一线索。 */
export function Signal({ quality }: { quality: Quality }) {
  const n = quality === "excellent" ? 3 : quality === "good" ? 2 : 1;
  return (
    <span className={`signal ${quality}`}>
      <svg width="14" height="12" viewBox="0 0 14 12" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <rect key={i} x={i * 5} y={8 - i * 4} width="3.5" height={4 + i * 4} rx="1" fill="currentColor" opacity={i < n ? 1 : 0.25} />
        ))}
      </svg>
      {`${t("信号", "Signal")} ${qualityText(quality)}`}
    </span>
  );
}

export function Note({ title, hint, children, tone = "warn" }: { title: string; hint?: string; children?: ReactNode; tone?: "warn" | "info" }) {
  return (
    <div className={`note ${tone === "info" ? "info" : ""}`} role="status">
      {tone === "info" ? <Info size={18} strokeWidth={1.75} /> : <AlertTriangle size={18} strokeWidth={1.75} />}
      <div>
        <b>{title}</b>
        {hint && <span>{hint}</span>}
      </div>
      {children}
    </div>
  );
}

export function Toast() {
  const toast = useStore((s) => s.toast);
  const [shown, setShown] = useState<number | null>(null);
  useEffect(() => {
    if (!toast) return;
    setShown(toast.id);
    const timer = setTimeout(() => setShown(null), 3500);
    return () => clearTimeout(timer);
  }, [toast]);
  if (!toast || shown !== toast.id) return null;
  return (
    <div className="toast" role="alert" onClick={() => setShown(null)}>
      {toast.text}
    </div>
  );
}

/** 底部弹层。用原生 <dialog>：焦点锁定、Esc 关闭、关掉后焦点回到原处都由浏览器负责。 */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  // 用 layout effect：卸载时要赶在节点移除之前 close()，浏览器才会把焦点还给打开它的按钮
  useLayoutEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => d?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onMouseDown={(e) => {
        // 点在弹层外面（遮罩）才关；内边距也算弹层自己，用坐标判断
        const r = e.currentTarget.getBoundingClientRect();
        if (e.target === e.currentTarget && (e.clientY < r.top || e.clientX < r.left || e.clientX > r.right)) onClose();
      }}
    >
      <div className="sheet-h">
        <b id={id}>{title}</b>
        <button type="button" className="icon-btn" aria-label={t("关闭", "Close")} onClick={onClose}>
          <X size={16} />
        </button>
      </div>
      {children}
    </dialog>
  );
}

/** 手动选择游戏窗口（自动识别失败时用）。 */
export function WindowPicker({ onClose }: { onClose: () => void }) {
  const [list, setList] = useState<GameWindow[] | null>(null);
  const cur = useStore((s) => s.settings?.advanced.window);
  useEffect(() => {
    api.listWindows().then(setList);
  }, []);
  const pick = async (w: GameWindow | null) => {
    const s = await api.pickWindow(w ? { process: w.process, title: w.title } : null);
    useStore.setState({ settings: s });
    onClose();
  };
  const mark = <span className="link">{t("当前", "Current")}</span>;
  return (
    <Sheet title={t("选择游戏窗口", "Pick the game window")} onClose={onClose}>
      <div className="list">
        <button className="item" onClick={() => pick(null)}>
          <span className="lbl">
            <span>{t("自动识别", "Automatic")}</span>
            <small>{t("按进程名和标题自动查找 Minecraft", "Finds Minecraft by process name and title")}</small>
          </span>
          {!cur && mark}
        </button>
        {list?.map((w) => (
          <button className="item" key={w.hwnd} onClick={() => pick(w)}>
            <span className="lbl">
              <span>{w.title}</span>
              <small>
                {w.process} · {w.w}×{w.h}
              </small>
            </span>
            {cur?.title === w.title && cur.process === w.process && mark}
          </button>
        ))}
      </div>
      {list === null && <p className="fine">{t("正在获取窗口列表…", "Listing windows…")}</p>}
      {list?.length === 0 && (
        <p className="fine">{t("没有可选择的窗口。请先启动游戏，并设为窗口化或无边框模式。", "No windows to pick. Open the game first and switch it to windowed or borderless.")}</p>
      )}
    </Sheet>
  );
}
