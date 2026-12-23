// 自动停止：首页一行显示条件和进度，点开在底部弹层里改。改完点保存才生效，免得选到一半就把正在钓的停了。

import { Timer } from "lucide-react";
import { useState } from "react";

import { t } from "../lib/i18n";
import { useStore } from "../lib/store";
import { autoStopProgress, autoStopText, hhmm } from "../lib/text";
import type { AutoStopKind, SessionView } from "../lib/types";
import { Item, NumberField, Segmented, Sheet } from "./ui";

type Kind = AutoStopKind;
const PRESETS = { minutes: [30, 60, 120, 240], catches: [50, 100, 200, 500] };
const LIMIT = { minutes: 24 * 60, catches: 100_000 };

/** 默认给第一个还没达到的预设。 */
function defaultValue(k: Kind, session: SessionView | null): number {
  if (k === "none") return 0;
  if (k === "at") return 7 * 60;
  const done = !session ? 0 : k === "minutes" ? session.activeMs / 60_000 : session.catches;
  const list = PRESETS[k];
  return list.slice(1).find((v) => v > done) ?? Math.min(LIMIT[k], Math.ceil((done * 1.5) / 10) * 10);
}

function presetLabel(k: "minutes" | "catches", v: number) {
  if (k === "catches") return t(`${v} 条`, `${v}`);
  return v < 60 ? t(`${v} 分钟`, `${v} min`) : t(`${v / 60} 小时`, `${v / 60} h`);
}

function AutoStopSheet({ onClose }: { onClose: () => void }) {
  const cur = useStore((s) => s.settings!.autoStop);
  const session = useStore((s) => s.status?.session ?? null);
  const patch = useStore((s) => s.patchSettings);
  const [kind, setKind] = useState<Kind>(cur.kind);
  const [value, setValue] = useState(cur.value);
  const change = (k: Kind) => {
    setKind(k);
    setValue(k === cur.kind ? cur.value : defaultValue(k, session));
  };
  const reached =
    !!session && ((kind === "minutes" && session.activeMs >= value * 60_000) || (kind === "catches" && session.catches >= value));
  const save = () => {
    void patch({ autoStop: { kind, value } });
    onClose();
  };
  return (
    <Sheet title={t("自动停止", "Auto stop")} onClose={onClose}>
      <Segmented
        label={t("停止条件", "Stop condition")}
        value={kind}
        onChange={change}
        options={[
          { value: "none", label: t("不限", "Never") },
          { value: "minutes", label: t("按时长", "Time") },
          { value: "catches", label: t("按条数", "Catches") },
          { value: "at", label: t("按时刻", "Clock") },
        ]}
      />
      {(kind === "minutes" || kind === "catches") && (
        <>
          <div className="chips">
            {PRESETS[kind].map((v) => (
              <button key={v} type="button" aria-pressed={v === value} onClick={() => setValue(v)}>
                {presetLabel(kind, v)}
              </button>
            ))}
          </div>
          <div className="list">
            <Item title={kind === "minutes" ? t("钓鱼时长", "Fishing time") : t("钓获条数", "Fish caught")} sub={kind === "minutes" ? t("不含暂停时间", "Pauses don't count") : undefined}>
              <NumberField
                label={t("自定义", "Custom")}
                value={value}
                min={1}
                max={LIMIT[kind]}
                suffix={kind === "minutes" ? t("分钟", "min") : t("条", "fish")}
                onCommit={setValue}
              />
            </Item>
          </div>
        </>
      )}
      {kind === "at" && (
        <div className="list">
          <Item title={t("停止时刻", "Stop at")} sub={t("早于当前时间则为次日", "Times earlier than now apply to the next day")}>
            <label className="field">
              <input
                type="time"
                aria-label={t("停止时刻", "Stop at")}
                value={hhmm(value)}
                onChange={(e) => {
                  const [h, m] = e.target.value.split(":").map(Number);
                  if (Number.isFinite(h) && Number.isFinite(m)) setValue(h * 60 + m);
                }}
              />
            </label>
          </Item>
        </div>
      )}
      <p className="fine">
        {reached
          ? t("本次钓鱼已达到该条件，保存后将立即停止。", "This session has already reached this condition. Saving will stop it immediately.")
          : kind === "none"
            ? t("持续钓鱼，直至手动停止或关闭游戏。", "Fishing continues until you stop it or close the game.")
            : t("达到条件后结束本次钓鱼，并发送系统通知。", "Ends the session and sends a notification.")}
      </p>
      <button className="primary" onClick={save}>
        {t("保存", "Save")}
      </button>
    </Sheet>
  );
}

/** plain：设置页用，不带图标和进度。 */
export function AutoStopItem({ plain }: { plain?: boolean }) {
  const a = useStore((s) => s.settings?.autoStop);
  const session = useStore((s) => s.status?.session ?? null);
  const [open, setOpen] = useState(false);
  if (!a) return null;
  const p = session && !plain ? autoStopProgress(a, session) : null;
  return (
    <>
      <Item
        icon={plain ? undefined : Timer}
        title={t("自动停止", "Auto stop")}
        sub={p?.left ? `${autoStopText(a)} · ${p.left}` : autoStopText(a)}
        progress={p?.ratio}
        onClick={() => setOpen(true)}
      />
      {open && <AutoStopSheet onClose={() => setOpen(false)} />}
    </>
  );
}
