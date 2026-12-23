# 更新日志 / Changelog

格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。
每个版本先写中文，`**English**` 下面是英文。

## [未发布]

## [1.1.0] - 2026-12-23

**新增**

- 首次使用时先选择钓鱼模式，再进入校准
- 首页显示自动停止条件及剩余进度，可直接修改
- 统计页可查看最近 30 天，无记录的日期留空
- 统计页可按月查看全部场次，不再限于最近 20 场
- 首页单独保留本次钓鱼出现的异常，可查看时间和原因
- 可在设置中直接阅读更新日志，不再跳转至 GitHub
- 热键被其他程序占用时给出提示
- 可在设置中直接下载并安装更新
- 游戏内浮层显示暂停原因、校准准备与校准结果，并提示下一步按键
- 首次关闭窗口并最小化到托盘时发送通知

**变更**

- 重新设计界面：全新的首页场景、统一的列表与控件样式、更清晰的文字对比度
- 校准预览显示整个游戏窗口，不再只显示右下部分；切回游戏前显示示意图
- 不常用的设置移至「高级」页；重置校准前需要确认
- 自动暂停期间（玩家操作、游戏不在前台等）按热键改为保持暂停，不再自动恢复；再按一次继续
- 在主窗口或托盘中点击「开始」「继续」时自动切换到游戏
- 钓鱼途中修改设置立即生效
- 手动暂停或切出游戏后，不再阻止电脑进入睡眠
- 统一界面与通知的用语，「甩竿」改称「抛竿」

**修复**

- 钓鱼途中重新校准时，引擎可能自动恢复并与校准同时点击
- 钓鱼途中以相同窗口尺寸重新校准后，本次钓鱼仍使用旧的校准结果
- 暂停或切出游戏时，按时刻自动停止不生效
- 挂机跨过午夜时，后半夜钓到的鱼计入前一天
- 更换热键时按下现有热键会直接开始钓鱼
- 浮层在设置中关闭时，浮层热键无效
- 数字输入框清空后被保存为最小值，或显示超出范围的数值
- 修改热键后，部分提示、通知及托盘菜单仍显示 F6
- 校准完成后，预览中的识别区域标记过小，难以辨认
- 首页状态文字中的中文显示为宋体

**English**

**Added**

- Choose a fishing mode before the first calibration
- Home shows the auto-stop condition and progress, and lets you change it there
- Stats can show the last 30 days, with gaps for days you didn't fish
- Stats can list every session, grouped by month, instead of only the last 20
- Home keeps the problems from the current session, with times and causes
- Release notes can be read in Settings instead of opening GitHub
- A notice when a hotkey is taken by another app
- Download and install updates from Settings
- The in-game overlay shows why fishing is paused, calibration readiness and results, and which key to press next
- A notification the first time closing the window moves the app to the tray

**Changed**

- Redesigned interface: a new Home scene, consistent lists and controls, and clearer text contrast
- The calibration preview shows the whole game window instead of its lower right part, with an example picture until you switch to the game
- Less-used settings moved to an Advanced page; resetting calibration now asks first
- Pressing the hotkey during an automatic pause (you are playing, the game is not in front, etc.) now keeps fishing paused; press it again to resume
- Start and Resume in the main window or tray switch to the game automatically
- Settings changed mid-session take effect right away
- The computer can sleep again while you have paused or switched away from the game
- Interface and notification wording is now consistent

**Fixed**

- Recalibrating mid-session could let the engine resume and click at the same time as the calibration
- Recalibrating mid-session at the same window size kept using the old calibration for that session
- Stopping at a set time didn't work while paused or away from the game
- Fish caught after midnight counted toward the previous day
- Pressing a current hotkey while choosing a new one started fishing
- The overlay hotkey did nothing when the overlay was turned off in Settings
- Clearing a number field saved the minimum, and out-of-range values could stay on screen
- Some hints, notifications and the tray menu still showed F6 after the hotkey was changed
- The detection area marker in the calibration preview was too small to see
- Chinese text in the Home status area fell back to a serif font

## [1.0.0] - 2026-10-09

首个正式版本，稳定版更新通道自此版本起提供更新。本版本基于 Tauri 与 Rust 重新实现，不兼容 0.1.x 的配置。
以下内容汇总自 1.0.0-beta.1 至 1.0.0-beta.4；相较 1.0.0-beta.4，本版本无功能变更。

**钓鱼模式**

- 钓鱼机模式：配合半自动钓鱼机使用，由钓鱼机完成收竿，AutoMoyu 负责重新抛竿
- 野钓模式：无需钓鱼机，可在任意水域使用，检测到咬钩后自动收竿并重新抛竿

**识别与校准**

- 首次使用时自动校准（约 10 秒），校准结果按窗口分辨率保存，无需手动框选区域或调整阈值
- 基于手持鱼竿的状态进行识别，适用于白天、夜晚、雨天及昼夜过渡时段
- 野钓模式通过咬钩水花声判断咬钩，仅采集 Minecraft 进程的音频，并过滤猫叫等有音调的环境声

**兼容性**

- 支持高延迟服务器：可区分服务器回弹造成的抛竿回跳，避免重复抛竿
- 检测到 Windows 空间音效（Dolby Atmos 等）时，在首页给出提示及「声音设置」入口，并自动切换为采集系统整体音频
- 检测到玩家在游戏内操作鼠标或键盘时自动暂停，操作结束后自动恢复

**界面与系统**

- 统计页、系统托盘、游戏内浮层、自定义热键、自动停止条件及系统通知
- 自动更新，提供稳定版与测试版两个通道；更新提示内可直接展开完整更新说明
- 支持简体中文与英文界面

**English**

First stable release. The stable update channel begins with this version. AutoMoyu has been reimplemented with Tauri and Rust; configuration from 0.1.x is not compatible.
The notes below consolidate 1.0.0-beta.1 through 1.0.0-beta.4. There are no functional changes relative to 1.0.0-beta.4.

**Fishing modes**

- Fish farm: for use with a semi-automatic fish farm. The farm reels in and AutoMoyu recasts
- Open water: no fish farm required. Works on any body of water; AutoMoyu reels in when a bite is detected, then recasts

**Detection and calibration**

- Automatic calibration on first use (about 10 seconds), stored per window resolution. No manual region selection or threshold tuning is required
- Detection is based on the state of the held fishing rod and works in daylight, at night, in rain and during dusk and dawn transitions
- Open water mode detects bites from the splash sound, capturing audio from the Minecraft process only, and filters out tonal ambient sounds such as cat meows

**Compatibility**

- High-latency servers: cast bounce-backs caused by server correction are distinguished from real reel-ins, preventing duplicate casts
- When Windows spatial sound (Dolby Atmos etc.) is enabled, the home page displays a notice with a shortcut to Sound settings, and audio capture falls back to system-wide output
- Fishing pauses automatically while the player uses the mouse or keyboard in game and resumes once input stops

**Interface and system**

- Statistics page, system tray, in-game overlay, configurable hotkeys, auto-stop conditions and system notifications
- Automatic updates with stable and beta channels; full release notes can be expanded within the update notice
- Simplified Chinese and English interface

## [1.0.0-beta.4] - 2026-10-09

**变更**

- 更新提示中的「完整更新说明」改为在提示内直接展开，不再跳转至 GitHub；收起状态下按整行截断

**English**

**Changed**

- "Full release notes" now expands within the update notice instead of opening GitHub; collapsed notes are truncated at line boundaries

## [1.0.0-beta.3] - 2026-10-09

**变更**

- 两种模式更名为「钓鱼机模式」与「野钓模式」，按使用场景命名；移除野钓模式的「测试版」标识

**新增**

- 检测到 Windows 空间音效（Dolby Atmos 等）时，在首页给出提示及「声音设置」入口，并自动切换为采集系统整体音频，以保证咬钩检测正常工作

**修复**

- 猫叫等动物叫声被误判为咬钩的问题

**English**

**Changed**

- The two modes have been renamed "Fish farm" and "Open water" to reflect where they are used; the "beta" label has been removed from Open water mode

**Added**

- When Windows spatial sound (Dolby Atmos etc.) is enabled, the home page displays a notice with a shortcut to Sound settings, and audio capture falls back to system-wide output so that bite detection continues to work

**Fixed**

- Cat meows and other animal calls were incorrectly detected as bites

## [1.0.0-beta.2] - 2026-10-07

**新增**

- 更新提示中新增「完整更新说明」链接，用于查看因篇幅过长而被截断的更新说明全文

**English**

**Added**

- A "Full release notes" link in the update notice for viewing release notes that are too long to display in full

## [1.0.0-beta.1] - 2026-10-07

首个公开测试版本。本版本基于 Tauri 与 Rust 重新实现，不兼容 0.1.x 的配置。

- 提供两种模式：自动甩竿（配合钓鱼机使用）与全自动（测试功能），无需手动框选区域或调整灵敏度
- 首次使用时自动校准（约 10 秒），校准结果按窗口分辨率保存
- 基于手持鱼竿的状态进行识别，适用于白天、夜晚、雨天及昼夜过渡时段
- 全自动模式通过咬钩水花声判断咬钩，仅采集 Minecraft 进程的音频
- 支持高延迟服务器：可区分服务器回弹造成的抛竿回跳，避免重复抛竿
- 检测到玩家在游戏内操作鼠标或键盘时自动暂停，操作结束后自动恢复
- 统计页、系统托盘、游戏内浮层、自定义热键、自动停止条件及系统通知
- 自动更新，提供稳定版与测试版两个通道
- 支持简体中文与英文界面

**English**

First public pre-release. AutoMoyu has been reimplemented with Tauri and Rust; configuration from 0.1.x is not compatible.

- Two modes: auto-cast (for use with a fish farm) and full auto (experimental). No manual region selection or sensitivity tuning is required
- Automatic calibration on first use (about 10 seconds), stored per window resolution
- Detection is based on the state of the held fishing rod and works in daylight, at night, in rain and during dusk and dawn transitions
- Full auto mode detects bites from the splash sound, capturing audio from the Minecraft process only
- High-latency servers: cast bounce-backs caused by server correction are distinguished from real reel-ins, preventing duplicate casts
- Fishing pauses automatically while the player uses the mouse or keyboard in game and resumes once input stops
- Statistics page, system tray, in-game overlay, configurable hotkeys, auto-stop conditions and system notifications
- Automatic updates with stable and beta channels
- Simplified Chinese and English interface

## [0.1.0] - 2026-07-11

基于 Python 与 tkinter 的原型版本，源码位于 `legacy/python/`，未发布安装包。

**English**

Prototype built with Python and tkinter. The source is kept in `legacy/python/`; no installer was published.

[未发布]: https://github.com/fineyh/AutoMoyu/compare/v1.1.0...HEAD
[1.1.0]: https://github.com/fineyh/AutoMoyu/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/fineyh/AutoMoyu/compare/v1.0.0-beta.4...v1.0.0
[1.0.0-beta.4]: https://github.com/fineyh/AutoMoyu/compare/v1.0.0-beta.3...v1.0.0-beta.4
[1.0.0-beta.3]: https://github.com/fineyh/AutoMoyu/compare/v1.0.0-beta.2...v1.0.0-beta.3
[1.0.0-beta.2]: https://github.com/fineyh/AutoMoyu/compare/v1.0.0-beta.1...v1.0.0-beta.2
[1.0.0-beta.1]: https://github.com/fineyh/AutoMoyu/compare/v0.1.0...v1.0.0-beta.1
[0.1.0]: https://github.com/fineyh/AutoMoyu/releases/tag/v0.1.0
