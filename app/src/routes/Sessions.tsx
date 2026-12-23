// 统计页的「全部场次」子页：按月分组，每次多加载一段。

import { useEffect, useState } from "react";

import { Item, Section, SubPage } from "../components/ui";
import { api } from "../lib/api";
import { isEn, t } from "../lib/i18n";
import { useStore } from "../lib/store";
import { dur, fish, modeName, monthDay, MONTHS } from "../lib/text";
import type { SessionRow } from "../lib/types";

const STEP = 30;

export function SessionItem({ r }: { r: SessionRow }) {
  const d = new Date(r.startedAt);
  const at = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  return (
    <Item
      title={<span className="num">{`${monthDay(d.getMonth() + 1, d.getDate())} ${at}`}</span>}
      sub={`${modeName(r.mode)} · ${dur(r.activeMs)}${r.source === "legacy" ? " · v0.1" : ""}`}
    >
      <span className={`qty ${r.catches === 0 ? "zero" : ""}`}>{fish(r.catches)}</span>
    </Item>
  );
}

export function Sessions({ total, onBack }: { total: number; onBack: () => void }) {
  const [rows, setRows] = useState<SessionRow[]>([]);
  const [limit, setLimit] = useState(STEP);
  const toast = useStore((s) => s.showToast);
  useEffect(() => {
    let live = true;
    api.sessions(limit).then((x) => live && setRows(x)).catch((e) => toast(String(e)));
    return () => {
      live = false;
    };
  }, [limit, toast]);

  const months = new Map<string, SessionRow[]>();
  for (const r of rows) {
    const d = new Date(r.startedAt);
    const [y, m] = [d.getFullYear(), d.getMonth()];
    const key = isEn() ? `${MONTHS[m]} ${y}` : `${y} 年 ${m + 1} 月`;
    months.set(key, [...(months.get(key) ?? []), r]);
  }
  const left = total - rows.length;
  return (
    <SubPage title={t("全部场次", "All sessions")} onBack={onBack}>
      {[...months].map(([title, list]) => (
        <Section key={title} title={title}>
          {list.map((r) => (
            <SessionItem key={r.id} r={r} />
          ))}
        </Section>
      ))}
      {rows.length === limit && left > 0 && (
        <button className="secondary" onClick={() => setLimit(limit + STEP)}>
          {t(`显示更多（剩余 ${left} 场）`, `Show more (${left} left)`)}
        </button>
      )}
    </SubPage>
  );
}
