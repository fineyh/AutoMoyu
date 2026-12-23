// 第一人称钓鱼画面的示意图（320×180，和游戏窗口同比例）：校准页还没有实时画面时显示，浏览器预览也用它当游戏画面。
// 鱼竿、快捷栏、准星的位置和大小对照实录画面。

type Pt = [number, number];
const rect = (x: number, y: number, w: number, h: number, fill: string) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`;

/** 固定种子的伪随机数：每次画出来都一样。 */
function rng(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

function backdrop() {
  const r = rng(7);
  const out: string[] = [];
  // 天空
  ["#7fb0f5", "#8bb9f7", "#99c3f8", "#a9cdf9"].forEach((c, i) => out.push(rect(0, i * 13, 320, 13, c)));
  for (const [x, y, w] of [[84, 12, 46], [94, 8, 24], [196, 18, 58], [212, 14, 28]]) out.push(rect(x, y, w, 5, "#e9f2fd"));
  // 对岸：沙滩、草坡和方块树
  out.push(rect(0, 48, 320, 5, "#d8c98f"), rect(0, 43, 132, 6, "#5f9a43"), rect(0, 40, 74, 4, "#6cab4c"), rect(214, 44, 106, 5, "#5f9a43"), rect(262, 40, 58, 5, "#6cab4c"));
  for (const [x, y] of [[6, 28], [32, 30], [62, 24], [104, 29], [234, 27], [270, 20], [298, 24]]) {
    out.push(rect(x + 7, y + 12, 4, 43 - y - 10, "#6b4a2b"), rect(x, y + 5, 18, 9, "#3c7a30"), rect(x + 3, y, 12, 6, "#4a8f3a"), rect(x + 3, y + 8, 5, 3, "#4a8f3a"));
  }
  // 水面：越近波纹越大
  ["#2f68c4", "#2c62ba", "#295bb0", "#2654a4", "#234d98"].forEach((c, i) => out.push(rect(0, [53, 62, 78, 102, 138][i], 320, [9, 16, 24, 36, 42][i], c)));
  for (let i = 0; i < 95; i++) {
    const d = r();
    const y = Math.round(55 + d * d * 122);
    const k = 0.35 + ((y - 53) / 127) * 1.3;
    out.push(rect(Math.round(r() * 320 - 10), y, Math.round((8 + r() * 16) * k), Math.max(1, Math.round(1.6 * k)), r() < 0.6 ? "#4a86dc" : "#1f4688"));
  }
  return out.join("");
}

// 鱼竿和物品贴图一样是 16×16 的像素画，再按握在手里的角度投影成有厚度的方块。
const O: Pt = [248, 78];
const E1: Pt = [4.6, 1.7]; // 贴图向右一格
const E2: Pt = [-1.6, 5.3]; // 贴图向下一格
const DEPTH: Pt = [5.4, -1.3];

function rod() {
  const cells: [number, number, string][] = [];
  for (let k = 0; k < 16; k++) {
    const grip = k >= 11;
    cells.push([k, k, grip ? "#5b3a1e" : "#7a5230"], [k + 1, k, grip ? "#7a5230" : k % 3 === 1 ? "#b98a55" : "#a37645"]);
  }
  // 卷线器
  cells.push([8, 9, "#b9c0ca"], [8, 10, "#8d96a3"], [9, 10, "#d9dee5"]);
  // 鱼线从竿梢垂下，末端是鱼钩
  for (let j = 1; j <= 8; j++) cells.push([0, j, j % 2 ? "#e6e9ee" : "#cfd5dd"]);
  cells.push([0, 9, "#c23b32"], [0, 10, "#f4f5f7"], [1, 11, "#aab2bd"], [2, 10, "#aab2bd"]);

  const at = (i: number, j: number): Pt => [O[0] + i * E1[0] + j * E2[0], O[1] + i * E1[1] + j * E2[1]];
  const add = (p: Pt, d: Pt): Pt => [p[0] + d[0], p[1] + d[1]];
  const poly = (pts: Pt[], fill: string) =>
    `<polygon points="${pts.map((p) => p.map((v) => v.toFixed(1)).join(",")).join(" ")}" fill="${fill}" stroke="${fill}" stroke-width=".3"/>`;
  const shade = (hex: string, k: number) =>
    "#" + [1, 3, 5].map((i) => Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * k)).toString(16).padStart(2, "0")).join("");
  const thin = (i: number, j: number) => i === 0 && j >= 1 && j <= 8;
  const depth = (i: number, j: number): Pt => (thin(i, j) ? [DEPTH[0] * 0.3, DEPTH[1] * 0.3] : DEPTH);
  const sides = cells.map(([i, j, c]) => {
    const [a, b, d] = [at(i, j), at(i + (thin(i, j) ? 0.45 : 1), j), at(i + (thin(i, j) ? 0.45 : 1), j + 1)];
    const z = depth(i, j);
    return poly([a, b, add(b, z), add(a, z)], shade(c, 1.22)) + poly([b, d, add(d, z), add(b, z)], shade(c, 0.68));
  });
  const fronts = cells.map(([i, j, c]) => {
    const w = thin(i, j) ? 0.45 : 1;
    return poly([at(i, j), at(i + w, j), at(i + w, j + 1), at(i, j + 1)], c);
  });
  return sides.join("") + fronts.join("");
}

/** 小像素图：每个字符一格，空格透明。 */
function sprite(x: number, y: number, rows: string[], pal: Record<string, string>) {
  return rows.map((row, j) => [...row].map((ch, i) => (pal[ch] ? rect(x + i, y + j, 1, 1, pal[ch]) : "")).join("")).join("");
}

function hud() {
  const out: string[] = [];
  // 准星
  out.push(rect(155, 89.5, 10, 1, "#fff"), rect(159.5, 85, 1, 10, "#fff"));
  // 生命值和饥饿值
  for (let i = 0; i < 10; i++) {
    out.push(rect(97 + i * 5.6, 153.5, 5, 5, "#2a1518"), sprite(98 + i * 5.6, 154.5, ["r r", "rrr", " r "], { r: "#e5352f" }));
    out.push(rect(218 - i * 5.6, 153.5, 5, 5, "#2a1d12"), sprite(219 - i * 5.6, 154.5, [" bb", "bbb", "wb "], { b: "#b5713a", w: "#efe3cf" }));
  }
  // 快捷栏
  out.push(rect(96, 162, 128, 16, "#1c1c1f"));
  for (let i = 0; i < 9; i++) out.push(rect(97 + i * 14, 163, 14, 14, "#8b8b8b"), rect(98 + i * 14, 164, 12, 12, "#4b4b4e"));
  const rodIcon = ["        bb", "       bbw", "      bb w", "     bb  w", "    bb   w", "   bb    w", "  bb    gw", " bb      g", "bb        ", "b         "];
  out.push(sprite(99, 165, rodIcon, { b: "#a37645", w: "#e6e9ee", g: "#aab2bd" }));
  const fish = ["          ", "      dd  ", "    dooo  ", "   doooooo", "d doooookd", "ddooooooo ", "d doooow  ", "   dooo   ", "    dd    ", "          "];
  out.push(sprite(113, 165, fish, { o: "#c9976a", d: "#8a5f3d", k: "#20140c", w: "#f0dcc0" }));
  const pick = ["  cccccc  ", " c    cbc ", "      b cc", "     b   c", "    b    c", "   b     c", "  b       ", " b        ", "b         ", "          "];
  out.push(sprite(127, 165, pick, { c: "#5fe0d8", b: "#8a5f3d" }));
  const torch = ["    yy    ", "    yo    ", "    oo    ", "    bb    ", "    bd    ", "    bb    ", "    bd    ", "    bb    ", "    bd    ", "          "];
  out.push(sprite(155, 165, torch, { y: "#fff2a8", o: "#f2a63a", b: "#8a5f3d", d: "#6b4a2b" }));
  // 选中第一格
  out.push(rect(95, 161, 18, 2, "#fff"), rect(95, 177, 18, 2, "#fff"), rect(95, 161, 2, 18, "#fff"), rect(111, 161, 2, 18, "#fff"));
  return out.join("");
}

export const sceneUrl =
  "data:image/svg+xml," +
  encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 320 180"><g shape-rendering="crispEdges">${backdrop()}</g>${rod()}<g shape-rendering="crispEdges">${hud()}</g></svg>`);
