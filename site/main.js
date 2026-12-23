// AutoMoyu 主页脚本：首屏像素场景、最新版本信息。
// 没有依赖和构建步骤；脚本不可用时页面内容和下载链接仍然完整。

const en = document.documentElement.lang === "en";
const t = (zh, eng) => (en ? eng : zh);
const dark = matchMedia("(prefers-color-scheme: dark)");
const still = matchMedia("(prefers-reduced-motion: reduce)");

/** 固定种子的伪随机数：每次画出来都一样。 */
function rng(seed) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** 小像素图：每个字符一格，点透明。 */
function sprite(g, x, y, rows, pal, flip = false) {
  rows.forEach((row, j) =>
    [...row].forEach((ch, i) => {
      if (!pal[ch]) return;
      g.fillStyle = pal[ch];
      g.fillRect(x + (flip ? row.length - 1 - i : i), y + j, 1, 1);
    }),
  );
}

/* ---------- 首屏场景 ---------- */

const DAY = {
  sky: ["#2459b8", "#2d66c8", "#3870cf", "#86b4f3"], far: "#5b9a86", near: "#3a7a5c", trunk: "#4d5a45",
  sea: ["#3f7ddb", "#2f68c6", "#2657ad", "#1d4896"], foam: "#a9ccfb", fish: "#1b438c", floor: "#173a7c", weed: "#2c7a68",
  orb: "#ffe27a", orb2: "#ffcf4d", lamp: "#d8dfea", line: "#ffffff",
};
const NIGHT = {
  sky: ["#101b3d", "#15254f", "#1c3165", "#27417e"], far: "#16264c", near: "#0e1934", trunk: "#0e1934",
  sea: ["#1f3c7c", "#183069", "#122555", "#0e1c44"], foam: "#5577bd", fish: "#0b1738", floor: "#0a1430", weed: "#17405a",
  orb: "#f3efd8", orb2: "#d3cfb8", lamp: "#ffd772", line: "#c7d3ee",
};

const BOBBER = ["..kk..", ".rprr.", ".rrrr.", ".rrrr.", ".wwwg.", ".wwwg.", ".bbbb.", "..aa.."];
const BOBBER_PAL = { k: "#3a2a1a", r: "#d42a2a", p: "#ff7a6e", w: "#f4f4f4", g: "#d5dce6", b: "#c8d6f2", a: "#a9c0ec" };
const FISHER = [
  "....hhhhh.....",
  "....hHHHh.....",
  ".hhhhhhhhhhh..",
  "....sssskk....",
  "....sessk.....",
  "....sssss.....",
  "...cccccc.....",
  "..ccccccCc....",
  "sscccccCCc....",
  "..ccccccCc....",
  "...ccccCCc....",
  "pppppppppp....",
  "pPPppppppp....",
  "pp............",
  "pp............",
  "bb............",
  "bbb...........",
];
const FISHER_PAL = { h: "#e2b85c", H: "#a9552f", s: "#e0aa82", e: "#2a1d18", k: "#4b3020", c: "#d9dfe9", C: "#aab4c6", p: "#39456a", P: "#2c3656", b: "#5a3b22" };
const COD = ["...dd......", "..ooooo...d", ".ooooooo.dd", "okoooooooo.", ".wwwoooo.dd", "..www.....d"];
const COD_PAL = { d: "#8a5f3d", o: "#c9976a", k: "#20140c", w: "#f0dcc0" };

// 一轮演示的时间点（秒）
const T = { land: 0.8, near: 3.4, bite: 7.2, reel: 7.9, caught: 8.7, end: 10 };

function scene() {
  const hero = document.querySelector(".hero");
  const intro = hero.querySelector(".intro .meta");
  const cv = hero.querySelector("canvas");
  const g = cv.getContext("2d");
  const hud = hero.querySelector(".hud");
  const label = hud.querySelector(".tx");
  const count = hud.querySelector("b");
  let W, H, sea, L;
  let clock = still.matches ? 4.2 : 1;
  let caught = 0;
  let counted = false;
  let paused = still.matches;
  let visible = true;
  let last = 0;

  const R = (x, y, w, h, c) => {
    g.fillStyle = c;
    g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  };

  function layout() {
    const box = hero.getBoundingClientRect();
    const cell = box.width < 700 ? 4 : 5;
    W = cv.width = Math.ceil(box.width / cell);
    H = cv.height = Math.ceil(box.height / cell);
    cv.style.width = `${W * cell}px`;
    cv.style.height = `${H * cell}px`;
    // 水面位置由文字区域决定：宽屏时场景在文字右侧，窄屏时整个场景排在文字下方
    const text = intro.getBoundingClientRect();
    const wide = box.width >= 1100;
    const below = (text.bottom - box.top) / cell;
    sea = Math.round(wide ? Math.max(H * 0.62, below + 17) : Math.max(H * 0.6, below + 60 / cell + 32));
    const dock = Math.round(Math.min(64, W * 0.27));
    const edge = W - dock;
    const top = sea - 7; // 码头面
    const fisher = { x: edge - 2, y: top - 13 };
    const reach = Math.min(30, Math.round(W * 0.2));
    const hand = [fisher.x, fisher.y + 8];
    const tip = [hand[0] - reach, hand[1] - 15];
    const right = Math.ceil((intro.parentElement.getBoundingClientRect().right - box.left) / cell) + 4;
    L = { wide, right, below, dock, edge, top, fisher, hand, tip, bob: tip[0] - Math.min(12, Math.round(W * 0.07)) };
    hud.style.setProperty("--x", `${Math.min(Math.max(L.bob * cell, 110), box.width - 130)}px`);
    hud.style.setProperty("--y", `${(tip[1] - 5) * cell - 44}px`);
    hud.classList.add("ready");
  }

  function backdrop(c, time) {
    const night = dark.matches;
    const s = sea;
    [0, 0.34, 0.66, 0.88].forEach((k, i) => R(0, s * k, W, s - s * k + 1, c.sky[i]));
    const r = rng(11);
    if (night) {
      for (let i = 0; i < W / 5; i++) {
        const x = r() * W, y = r() * s * 0.8, tw = r();
        if (x < L.right && y > 12 && y < L.below + 2) continue;
        if (tw > 0.75 && Math.floor(time * 0.7 + tw * 20) % 3 === 0) continue;
        R(x, y, 1, 1, tw > 0.5 ? "#dfe7fb" : "#7f92c4");
      }
    } else if (L.wide) {
      g.save();
      g.beginPath();
      g.rect(L.right, 0, W, s);
      g.clip();
      for (let i = 0; i < 3; i++) {
        const x = L.right - 24 + ((i * 0.37 + 0.3 + time * 0.002) % 1) * (W - L.right + 44), y = s * (0.16 + 0.17 * ((i * 2) % 3));
        const w = 18 + r() * 14;
        R(x, y, w, 3, "#dbe8fd");
        R(x + 4, y - 3, w * 0.5, 3, "#f3f8ff");
        R(x - 5, y + 3, w + 11, 2, "#c5d9fa");
      }
      g.restore();
    }
    // 太阳 / 月亮
    const ox = Math.round(L.wide ? W * 0.9 : W * 0.13), oy = L.wide ? Math.round(s * 0.24) : s - 21;
    R(ox - 4, oy - 6, 8, 12, c.orb); R(ox - 6, oy - 4, 12, 8, c.orb); R(ox - 5, oy - 5, 10, 10, c.orb);
    R(ox - 3, oy - 2, 3, 3, c.orb2); R(ox + 1, oy + 2, 2, 2, c.orb2); R(ox + 1, oy - 4, 1, 1, c.orb2);
    // 对岸：远山和方块树
    for (let x = 0; x < W; x += 8) R(x, s - 4 - Math.round((Math.sin(x * 0.045) + Math.sin(x * 0.11 + 2)) * 1.6 + 2), 8, 12, c.far);
    for (let x = 0; x < W; x += 6) R(x, s - 1 - Math.max(0, Math.round(Math.sin(x * 0.06 + 1.4) * 3)), 6, 8, c.near);
    for (let x = 5; x < W; x += 15 + r() * 26) {
      const base = s - 1 - Math.max(0, Math.round(Math.sin(x * 0.06 + 1.4) * 3));
      R(x + 2, base - 3, 1, 3, c.trunk); R(x, base - 6, 5, 3, c.near); R(x + 1, base - 8, 3, 2, c.near);
    }
  }

  function water(c, time) {
    const d = H - sea;
    [0, 0.2, 0.48, 0.76].forEach((k, i) => R(0, sea + d * k, W, d - d * k + 1, c.sea[i]));
    for (let x = 0; x < W; x += 4) if ((x / 4 + Math.floor(time * 1.5)) % 5 < 3) R(x, sea, 4, 1, c.foam);
    const r = rng(5);
    for (let i = 0; i < W / 9; i++) {
      const k = r();
      const x = (r() * W + Math.round(Math.sin(time * 0.4 + i) * 3)) % W;
      R(x, sea + 3 + k * k * d * 0.55, 3 + r() * 9, 1, c.sea[k < 0.45 ? 0 : 1]);
    }
    // 游动的鱼影
    for (let i = 0; i < Math.max(3, W / 42); i++) {
      const dir = i % 2 ? 1 : -1;
      const v = 1.6 + r() * 2.6;
      const x = (((r() * (W + 30) + dir * v * time) % (W + 30)) + W + 30) % (W + 30) - 15;
      const y = sea + d * (0.42 + r() * 0.36);
      R(x, y, 6, 2, c.fish); R(x + 1, y - 1, 4, 4, c.fish); R(dir > 0 ? x - 2 : x + 6, y - 1, 2, 4, c.fish);
    }
    // 水底
    for (let x = 0; x < W; x += 7) R(x, H - 3 - Math.round((Math.sin(x * 0.07) + 1) * 1.6), 7, 9, c.floor);
    for (let x = 4; x < W; x += 13 + r() * 24) {
      const h = 4 + Math.round(r() * 6);
      for (let j = 0; j < h; j++) R(x + (Math.floor(time * 1.2 + j / 2 + x) % 2), H - 4 - j, 1, 1, c.weed);
    }
  }

  function dock(c) {
    const { edge, top, dock: w, fisher } = L;
    for (let x = edge + 5; x < W; x += 20) { R(x, top + 3, 3, H - top, "#5b3e25"); R(x, top + 3, 1, H - top, "#7a5533"); }
    g.globalAlpha = 0.45;
    R(edge, sea + 1, w, H - sea, c.sea[2]);
    g.globalAlpha = 1;
    R(edge, top, w, 3, "#a37645"); R(edge, top, w, 1, "#c79a63"); R(edge, top + 3, w, 1, "#6b4a2b");
    for (let x = edge + 7; x < W; x += 8) R(x, top, 1, 3, "#7a5230");
    // 水桶和灯
    const lx = Math.min(W - 6, edge + 30);
    if (dark.matches) { g.globalAlpha = 0.16; R(lx - 8, top - 21, 18, 16, c.lamp); R(lx - 5, top - 24, 12, 22, c.lamp); g.globalAlpha = 1; }
    R(lx, top - 16, 2, 16, "#5b3e25"); R(lx - 1, top - 17, 4, 5, c.lamp); R(lx - 1, top - 18, 4, 1, "#3b2a1b");
    if (w > 24) { R(edge + 15, top - 6, 7, 6, "#8d96a3"); R(edge + 15, top - 6, 7, 1, "#d9dee5"); R(edge + 20, top - 5, 2, 5, "#737c8a"); }
    sprite(g, fisher.x, fisher.y, FISHER, FISHER_PAL);
  }

  function stroke(a, b, c, w = 1) {
    const n = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), 1);
    for (let i = 0; i <= n; i++) R(a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n, 1, w, c);
  }

  function tackle(c, time) {
    const { hand, tip, bob } = L;
    const s = clock;
    const bent = s > T.bite && s < T.caught ? 3 : 0;
    const top = [tip[0] + bent, tip[1] + bent];
    stroke([hand[0] + 3, hand[1] + 2], top, "#7a5230", 2);
    stroke([hand[0] + 3, hand[1] + 2], top, "#c79a63");

    let x = bob, y = sea - 4, fish = null;
    if (s < T.land) {
      const k = s / T.land;
      x = top[0] + (bob - top[0]) * k;
      y = top[1] + (sea - 4 - top[1]) * k * k - Math.sin(k * Math.PI) * 6;
    } else if (s < T.bite) {
      y += Math.floor(time * 1.3) % 2;
      if (s > T.near) fish = [bob + 1 + (1 - (s - T.near) / (T.bite - T.near)) * -Math.min(60, bob + 14), sea + 15, true];
    } else if (s < T.reel) {
      y += 4;
      fish = [bob + 1, sea + 16, true];
      const k = (s - T.bite) / (T.reel - T.bite);
      for (let i = 0; i < 7; i++) R(bob - 6 + i * 2.6, sea - 1 - Math.sin(k * Math.PI) * (4 + ((i * 5) % 4) * 2.4), 1, 2, "#ffffff");
      R(bob - 6 - k * 5, sea, 17 + k * 10, 1, "#ffffff");
    } else if (s < T.caught) {
      const k = (s - T.reel) / (T.caught - T.reel);
      x = bob + (top[0] - bob) * k;
      y = sea - (sea - top[1] - 5) * k;
      fish = [x - 1, y + 16, true];
    } else {
      x = top[0];
      y = top[1] + 5;
      fish = [x - 1, y + 16, true];
    }
    x = Math.round(x); y = Math.round(y);
    // 鱼线：略微下垂
    const n = Math.max(8, Math.abs(top[0] - x) + Math.abs(y - top[1]));
    const sag = s > T.land && s < T.bite ? 5 : 0;
    for (let i = 0; i <= n; i++) {
      const k = i / n;
      R(top[0] + (x + 2 - top[0]) * k, top[1] + (y - top[1]) * k + Math.sin(k * Math.PI) * sag, 1, 1, c.line);
    }
    if (s > T.land) {
      g.globalAlpha = 0.7;
      R(x + 3, y + 8, 1, 10, c.line);
      g.globalAlpha = 1;
      R(x + 3, y + 18, 1, 2, "#e6ebf4"); R(x + 2, y + 19, 1, 1, "#e6ebf4");
    }
    if (fish) sprite(g, Math.round(fish[0]) - 8, Math.round(fish[1]), COD, COD_PAL, fish[2]);
    sprite(g, x, y, BOBBER, BOBBER_PAL);
    if (s >= T.land && s < T.reel) {
      // 浸在水中的部分蒙上水色
      g.globalAlpha = 0.55;
      R(x, sea + 1, 6, 6, c.sea[0]);
      g.globalAlpha = 1;
      R(x - 3, sea, 3, 1, c.foam); R(x + 6, sea, 3, 1, c.foam);
    }
  }

  function status() {
    const s = clock;
    let text;
    if (paused) text = t("已暂停", "Paused");
    else if (s < T.land) text = t("抛竿", "Casting");
    else if (s < T.bite) text = t(`等待上钩 ${(s - T.land).toFixed(1)} 秒`, `Waiting for a bite ${(s - T.land).toFixed(1)}s`);
    else if (s < T.caught) text = t("收竿", "Reeling in");
    else text = t("已钓获", "Caught");
    if (label.textContent !== text) label.textContent = text;
    if (count.textContent !== String(caught)) count.textContent = caught;
    hud.classList.toggle("paused", paused);
  }

  let time = 0;
  function draw() {
    const c = dark.matches ? NIGHT : DAY;
    g.clearRect(0, 0, W, H);
    backdrop(c, time);
    water(c, time);
    dock(c);
    tackle(c, time);
    status();
  }

  // 像素画每秒 15 帧足够；离开首屏、切换标签页或暂停时不绘制
  function tick(now) {
    if (paused || !visible) return void (last = 0);
    requestAnimationFrame(tick);
    if (last && now - last < 66) return;
    const dt = last ? Math.min(0.2, (now - last) / 1000) : 0;
    last = now;
    time += dt;
    clock += dt;
    if (clock >= T.caught && !counted) { counted = true; caught++; }
    if (clock >= T.end) { clock = 0; counted = false; }
    draw();
  }
  const run = () => { last = 0; requestAnimationFrame(tick); };

  hud.addEventListener("click", () => {
    paused = !paused;
    hud.setAttribute("aria-label", paused ? t("播放动画", "Play animation") : t("暂停动画", "Pause animation"));
    draw();
    if (!paused) run();
  });
  if (paused) hud.setAttribute("aria-label", t("播放动画", "Play animation"));

  const size = new ResizeObserver(() => { layout(); draw(); });
  size.observe(hero);
  const seen = new IntersectionObserver(([e]) => {
    const was = visible;
    visible = e.isIntersecting;
    if (visible && !was && !paused) run();
  });
  seen.observe(hero);
  dark.addEventListener("change", draw);
  layout();
  draw();
  if (!paused) run();
}

/* ---------- 最新版本 ---------- */

// 页面中写有发布时的版本号；能连上 GitHub 时换成最新版，并直接指向安装包
async function latest() {
  try {
    const res = await fetch("https://api.github.com/repos/fineyh/AutoMoyu/releases/latest");
    if (!res.ok) return;
    const rel = await res.json();
    const exe = rel.assets?.find((a) => a.name.endsWith("-setup.exe"));
    if (!exe || !/^v[\d.]+$/.test(rel.tag_name) || !exe.browser_download_url.startsWith("https://github.com/fineyh/AutoMoyu/")) return;
    for (const el of document.querySelectorAll("[data-version]")) el.textContent = rel.tag_name;
    for (const el of document.querySelectorAll("[data-size]")) el.textContent = `${(exe.size / 1e6).toFixed(1)} MB`;
    for (const el of document.querySelectorAll("[data-download]")) el.href = exe.browser_download_url;
  } catch {
    // 离线或接口限流：保留页面中的版本号和 Releases 链接
  }
}

scene();
latest();
