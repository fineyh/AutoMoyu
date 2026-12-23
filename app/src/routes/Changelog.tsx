// 设置里的「更新日志」子页：当前版本展开，其余收起。

import { ChevronDown } from "lucide-react";
import { Fragment } from "react";

import { SubPage } from "../components/ui";
import { releases, type Block } from "../lib/changelog";
import { t } from "../lib/i18n";

/** 新增 / 变更 / 修复用颜色区分，其他小标题保持中性。 */
function tone(head: string) {
  if (/^(新增|Added)$/.test(head)) return "add";
  if (/^(变更|Changed)$/.test(head)) return "chg";
  if (/^(修复|Fixed)$/.test(head)) return "fix";
  return "";
}

function inline(s: string) {
  return s.split("`").map((x, i) => (i % 2 ? <code key={i}>{x}</code> : <Fragment key={i}>{x}</Fragment>));
}

function Notes({ blocks }: { blocks: Block[] }) {
  return (
    <div className="log">
      {blocks.map((b, i) =>
        b.kind === "head" ? (
          <h3 key={i} className={tone(b.text)}>
            {b.text}
          </h3>
        ) : b.kind === "text" ? (
          <p key={i}>{inline(b.text)}</p>
        ) : (
          <ul key={i}>
            {b.items.map((x) => (
              <li key={x}>{inline(x)}</li>
            ))}
          </ul>
        ),
      )}
    </div>
  );
}

export function Changelog({ version, onBack }: { version: string; onBack: () => void }) {
  const list = releases(version);
  const open = Math.max(0, list.findIndex((r) => r.version === version));
  return (
    <SubPage title={t("更新日志", "Release notes")} onBack={onBack}>
      {list.map((r, i) => (
        <details key={r.version} className="ver" open={i === open}>
          <summary>
            <b className="num">{r.version}</b>
            {r.version === version && <span className="cur">{t("当前版本", "Current")}</span>}
            <span className="date num">{r.date ?? t("未发布", "Unreleased")}</span>
            <ChevronDown size={16} className="chev" />
          </summary>
          <Notes blocks={r.blocks} />
        </details>
      ))}
    </SubPage>
  );
}
