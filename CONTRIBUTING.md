# 参与开发

欢迎通过 Issue 和 Pull Request 参与本项目。涉及新功能或识别算法的较大改动，请先创建 Issue 讨论方案，再着手实现。

## 开发环境

- Windows 10 2004 或更高版本（平台层仅支持 Windows）
- [Rust](https://rustup.rs/) stable 工具链及 MSVC 生成工具（安装 Visual Studio Build Tools 时选择「使用 C++ 的桌面开发」）
- Node.js 22
- pnpm：版本由根目录 `package.json` 的 `packageManager` 字段指定，执行 `corepack enable` 后自动启用

## 常用命令

```bash
pnpm install             # 安装依赖
pnpm dev                 # 启动桌面应用，前端支持热重载
pnpm web                 # 仅启动界面，使用模拟数据，地址为 http://localhost:1420/
pnpm typecheck           # 前端类型检查
cargo test --workspace   # 运行全部 Rust 测试
pnpm build               # 构建安装包，输出至 target/release/bundle/nsis/
```

使用 `pnpm web` 调试界面时无需启动游戏，可通过 URL 参数切换场景与语言，例如 `http://localhost:1420/?mock=paused&lang=en`：

| 参数 | 可选值 |
| --- | --- |
| `mock` | `running`（默认）、`idle`、`paused`、`takeover`、`firstrun`、`prepare`、`calib`、`done`、`failed`、`nowin`、`update`、`spatial`、`hotkey`、`empty` |
| `lang` | `zh`、`en` |

其他参数见 [app/src/lib/mock.ts](app/src/lib/mock.ts) 开头的注释。

## 目录结构

```text
crates/moyu-core    识别算法与状态机，不依赖平台 API
crates/moyu-win     Windows 平台层：窗口查找、画面截取、模拟输入、进程音频采集、键鼠钩子
crates/moyu-bench   命令行工具：平台检测、录制、离线评估
src-tauri/          桌面应用：后台服务、校准流程、统计数据库（SQLite）、托盘、浮层、热键、自动更新
app/                用户界面（React、TypeScript、Tailwind CSS）
tools/fakegame/     模拟游戏窗口与端到端测试脚本
legacy/python/      v0.1 的 Python 原型，仅供参考，不再维护
```

识别相关的逻辑应置于 `moyu-core`，且不包含 I/O 操作，以便使用录制数据进行可重复的测试。

## 评估识别效果

修改识别算法时，请使用真实游戏录像对比修改前后的结果。录像体积较大且包含个人游戏画面，因此 `fixtures/` 下的录像不纳入版本控制，需自行录制。

```bash
# 检查窗口查找、画面截取与音频采集是否正常
cargo run -p moyu-bench -- probe

# 录制，按 Ctrl+C 结束，默认最长 15 分钟
cargo run -p moyu-bench --release -- record fixtures/day-machine --scenario machine

# 评估
cargo run -p moyu-bench --release -- analyze fixtures/day-machine
```

录制期间由开发者手动钓鱼，程序仅作记录，不发送点击。请保持窗口尺寸不变，并按实际场景选择 `--scenario`：

- `machine`：使用钓鱼机，每次右键均视为抛竿。
- `manual`：不使用钓鱼机，从鱼线收回的状态开始，右键依次视为抛竿和收竿。

`analyze` 使用前两轮数据进行校准，其余数据用于测试，输出鱼竿状态识别的准确率与区分度；对于 `manual` 录像，还会输出咬钩检测的召回率与误报数。设置环境变量 `MOYU_VERBOSE=1` 可列出识别错误的帧。

`dusk` 将白天与夜晚的两段录像逐渐混合，用于模拟昼夜过渡。两段录像应在同一地点、以相同的窗口尺寸录制：

```bash
cargo run -p moyu-bench --release -- dusk fixtures/day-machine fixtures/night-machine
```

## 端到端测试

端到端测试无需安装游戏，但需要 Python 3。脚本会启动模拟游戏窗口和 debug 版 AutoMoyu，依次完成校准和 25 秒的自动钓鱼，并输出双方记录的钓获数量；AutoMoyu 记录的钓获数量不少于 3 条即为通过。

debug 版从开发服务器加载界面，因此需先在另一终端中运行 `pnpm web`，然后执行：

```bash
cargo build -p automoyu
python tools/fakegame/e2e.py
```

运行前请注意：

- 请先退出游戏和正在运行的 AutoMoyu。测试期间脚本会切换前台窗口、移动鼠标并发送 F6 按键，请勿操作电脑。
- 脚本会重置 `%APPDATA%\AutoMoyu` 中的设置与校准数据，并写入测试产生的统计记录。原数据会事先备份至 `%APPDATA%\AutoMoyu.e2e-backup`，但不会自动恢复；再次运行时，已有备份将被覆盖。

## 提交 Pull Request

提交前请确认：

- `cargo test --workspace` 与 `pnpm typecheck` 均已通过，CI 会执行相同的检查。
- 新增或修改的界面文案同时提供中文和英文，写法为 `t("中文", "English")`。
- 涉及识别算法的改动，在 Pull Request 中附上修改前后的 `analyze` 结果。
- 用户可感知的改动，已在 [CHANGELOG.md](CHANGELOG.md) 的「未发布」部分以中文和英文说明。
- 提交信息使用英文，并遵循现有格式，例如 `feat: ...`、`fix: ...`、`docs: ...`、`chore: ...`，冒号后以小写字母开头。

## 发布流程（维护者）

1. 更新 `CHANGELOG.md`：将「未发布」部分的内容归入新版本，注明版本号与日期，并更新文末的版本对比链接。发布正式版时，需汇总其所有测试版的更新内容，因为正式版发布后，软件内的更新日志不再显示相应的测试版。
2. 更新 `Cargo.toml`、`src-tauri/tauri.conf.json` 和 `app/package.json` 中的版本号，并同步更新 `Cargo.lock`。
3. 提交改动，然后创建并推送标签：

   ```bash
   git tag v1.2.3
   git push origin master v1.2.3
   ```

推送 `v*` 标签后，GitHub Actions 会构建 NSIS 安装包、对更新包进行签名、生成 `latest.json`，并将 `CHANGELOG.md` 中对应版本的内容作为发布说明。如缺少对应版本的内容，发布将失败。

版本号包含 `-` 的版本（如 `v1.0.0-beta.2`）会标记为预发布版本，仅向选择「测试版」更新通道的用户推送；正式版向两个通道的用户推送。

发布前需在仓库的 Secrets 中配置签名私钥 `TAURI_SIGNING_PRIVATE_KEY`；如私钥设有密码，还需配置 `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`。请妥善备份签名私钥：一旦丢失，已安装的客户端将无法接收后续更新。
