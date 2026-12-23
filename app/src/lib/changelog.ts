// 更新日志：直接打包仓库根目录的 CHANGELOG.md，离线也能看。

import raw from "../../../CHANGELOG.md?raw";

import { t } from "./i18n";

export type Block = { kind: "head"; text: string } | { kind: "text"; text: string } | { kind: "list"; items: string[] };
export interface Release { version: string; date: string | null; blocks: Block[] }

/** 每一节中文在前，"**English**" 之后是英文；只取当前语言。 */
export function pickLang(body: string): string {
  const [zh, en] = body.split(/^\*\*English\*\*\s*$/m);
  return t(zh, en ?? zh);
}

function parseBlocks(md: string): Block[] {
  const out: Block[] = [];
  for (const line of md.split("\n").map((l) => l.trim())) {
    const head = /^\*\*(.+)\*\*$/.exec(line);
    const last = out[out.length - 1];
    if (!line || /^\[.+\]: /.test(line)) continue; // 空行、文末的链接定义
    if (head) out.push({ kind: "head", text: head[1] });
    else if (!line.startsWith("- ")) out.push({ kind: "text", text: line });
    else if (last?.kind === "list") last.items.push(line.slice(2));
    else out.push({ kind: "list", items: [line.slice(2)] });
  }
  return out;
}

/**
 * 已发布的版本，新的在前。正式版的说明已汇总它的各个测试版（1.1.0-beta.1 → 1.1.0），正式版出来后那些测试版不再列出。
 * 正在运行的版本还没写进日志（测试安装包）时，把「未发布」那一节当作它的内容。
 */
export function releases(current: string): Release[] {
  const parts = raw.replace(/\r\n/g, "\n").split(/^## /m).slice(1);
  const all = parts.map((p) => {
    const nl = p.indexOf("\n");
    const [, version, date] = /^\[(.+?)\](?: - (\S+))?/.exec(p.slice(0, nl)) ?? ["", "", ""];
    return { version, date: date || null, blocks: parseBlocks(pickLang(p.slice(nl))) };
  });
  const known = all.some((r) => r.version === current);
  return all.flatMap((r) => {
    if (r.version.startsWith("0.")) return []; // Python 原型，没有发布过安装包
    if (r.date) {
      const stable = r.version.split("-")[0];
      const replaced = stable !== r.version && r.version !== current && all.some((x) => x.version === stable);
      return replaced ? [] : [r];
    }
    return !known && current && r.blocks.length ? [{ ...r, version: current }] : [];
  });
}
