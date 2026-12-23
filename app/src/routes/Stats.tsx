// 统计：累计、每日条数、上钩用时分布、场次列表；导出 CSV。

import { ChartColumn, Table2 } from "lucide-react";
import { useEffect, useState } from "react";

import { BarChart } from "../components/BarChart";
import { Item, Section, Segmented, useSubPage } from "../components/ui";
import { api, saveDialog } from "../lib/api";
import { plural, t } from "../lib/i18n";
import { useStore } from "../lib/store";
import { fish, monthDay } from "../lib/text";
import type { StatsView } from "../lib/types";
import { SessionItem, Sessions } from "./Sessions";

function md(date: string) {
  const [, m, d] = date.split("-").map(Number);
  return { short: `${m}/${d}`, long: monthDay(m, d) };
}

export function Stats() {
  const [v, setV] = useState<StatsView | null>(null);
  const [days, setDays] = useState<7 | 30>(7);
  const [table, setTable] = useState(false);
  const { page, open, close } = useSubPage<"sessions">();
  const toast = useStore((s) => s.showToast);
  const running = useStore((s) => !!s.status?.session);
  useEffect(() => {
    let live = true;
    api.stats(days).then((x) => live && setV(x)).catch((e) => toast(String(e)));
    return () => {
      live = false;
    };
  }, [running, days, toast]);

  const exportCsv = async () => {
    const p = await saveDialog(t("AutoMoyu-场次.csv", "AutoMoyu-sessions.csv"), "CSV", ["csv"]);
    if (!p) return;
    try {
      const n = await api.exportCsv(p);
      toast(t(`已导出 ${n} 场`, `Exported ${plural(n, "session", "sessions")}`));
    } catch (e) {
      toast(t(`导出失败：${e}`, `Export failed: ${e}`));
    }
  };

  if (!v) return <div className="page" aria-busy="true" />;
  const s = v.summary;
  if (page === "sessions") return <Sessions total={s.sessions} onBack={close} />;
  const mins = Math.round(s.activeMs / 60_000);
  const hasBites = v.biteBuckets.some((b) => b.count > 0);
  const hasDays = v.days.some((d) => d.catches > 0);
  const sep = t("，", ", ");
  const unit = t("条", "fish");

  if (s.sessions === 0) {
    return (
      <div className="page">
        <div className="blank">
          <ChartColumn size={28} strokeWidth={1.5} />
          <b>{t("暂无记录", "No records yet")}</b>
          <span>{t("完成一次钓鱼后，将在此显示条数和上钩用时", "Finish a session to see your catches and bite times")}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <div className="kpis">
        <div>
          <b>{s.catches}</b>
          <span>{t("累计条数", "Fish caught")}</span>
        </div>
        <div>
          <b>
            {mins >= 60 && (
              <>
                {Math.floor(mins / 60)}
                <small>{t("时", "h")}</small>
              </>
            )}
            {mins % 60}
            <small>{t("分", "m")}</small>
          </b>
          <span>{t("累计时长", "Time fishing")}</span>
        </div>
        <div>
          <b>{s.sessions}</b>
          <span>{t("场次", "Sessions")}</span>
        </div>
      </div>

      <div className="card">
        <div className="card-h">
          <b>{t("每日条数", "Fish per day")}</b>
          <div className="r">
            <Segmented<7 | 30>
              size="mini"
              label={t("时间范围", "Range")}
              value={days}
              onChange={setDays}
              options={[
                { value: 7, label: t("7 天", "7 d") },
                { value: 30, label: t("30 天", "30 d") },
              ]}
            />
            <button className="icon-btn" aria-pressed={table} title={table ? t("显示图表", "Show charts") : t("显示表格", "Show tables")} onClick={() => setTable(!table)}>
              {table ? <ChartColumn size={16} /> : <Table2 size={16} />}
            </button>
          </div>
        </div>
        {hasDays ? (
          <BarChart
            unit={unit}
            showTable={table}
            ariaLabel={`${t("每日条数：", "Fish per day: ")}${v.days.map((d) => `${md(d.date).long} ${fish(d.catches)}`).join(sep)}`}
            bars={v.days.map((d) => ({ key: d.date, label: md(d.date).short, title: md(d.date).long, value: d.catches }))}
          />
        ) : (
          <div className="blank sm">{t(`最近 ${days} 天无钓鱼记录`, `No fishing in the last ${days} days`)}</div>
        )}
      </div>

      {hasBites && (
        <div className="card">
          <div className="card-h">
            <b>{t("上钩用时", "Time to bite")}</b>
            <span>
              {s.avgBiteMs ? t(`平均 ${(s.avgBiteMs / 1000).toFixed(1)} 秒`, `avg ${(s.avgBiteMs / 1000).toFixed(1)} s`) : ""}
            </span>
          </div>
          <BarChart
            unit={unit}
            showTable={table}
            ariaLabel={`${t("上钩用时分布：", "Time to bite: ")}${v.biteBuckets.map((b) => `${b.label} ${t("秒", "s")} ${fish(b.count)}`).join(sep)}`}
            bars={v.biteBuckets.map((b) => ({ key: b.label, label: b.label, title: `${b.label} ${t("秒", "s")}`, value: b.count }))}
            axis={t("秒", "seconds")}
          />
        </div>
      )}

      <Section
        title={t("最近场次", "Recent sessions")}
        action={
          <button className="link" onClick={exportCsv}>
            {t("导出 CSV", "Export CSV")}
          </button>
        }
      >
        {v.recent.map((r) => (
          <SessionItem key={r.id} r={r} />
        ))}
        {s.sessions > v.recent.length && <Item title={t(`查看全部 ${s.sessions} 场`, `View all ${s.sessions} sessions`)} onClick={() => open("sessions")} />}
      </Section>
      {s.since && <p className="fine c">{t(`统计自 ${s.since} 起`, `Statistics since ${s.since}`)}</p>}
    </div>
  );
}
