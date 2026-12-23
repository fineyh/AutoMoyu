//! 钓鱼服务线程：15 Hz 循环里做 找窗口 → 截图 → 分类 → 状态机 → 点击，
//! 也负责校准流程、写统计库、向界面推状态。
//!
//! 所有 Windows 资源（截图 DC、防睡眠、声音采集）都只在这个线程里创建和销毁。

use std::sync::mpsc::{self, Receiver, Sender};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use moyu_core::bite_audio::{AudioLevel, BiteAudioDetector};
use moyu_core::calibrate::{CalError, CalOutput, Calibrator, Geometry, Quality, Source};
use moyu_core::engine::{Engine, Event, Mode, Observation, Output, PauseReason, Phase, StopReason, WindowObs};
use moyu_core::{Grid, RelRect, RodModel, RodState};
use moyu_win::activity::{self, ActivityMonitor};
use moyu_win::audio::{AudioCapture, AudioSource};
use moyu_win::power::KeepAwake;
use moyu_win::{window, GameWindow, ScreenCapture};
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};

use crate::calib_store::{self, Stored};
use crate::i18n::t;
use crate::settings::{BiteSource, Settings, WindowMatch};
use crate::stats::Stats;
use crate::{notify, overlay, tray};

const TICK: Duration = Duration::from_millis(66);
const SCAN_EVERY: Duration = Duration::from_secs(2);
const COUNTDOWN_MS: u64 = 3_000;
const PREVIEW_EVERY: Duration = Duration::from_millis(700);

pub enum Cmd {
    /// F6：含义随状态变化（校准准备中 → 开始校准；运行中 → 暂停/继续；空闲 → 开始）。
    /// `from_ui`：在主窗口或托盘里点的，要继续/开始时先切到游戏；真按热键时不抢焦点。
    Hotkey { from_ui: bool },
    Start,
    TogglePause,
    Stop,
    CalOpen,
    CalStart,
    CalCancel,
    CalReset,
    ToggleOverlay,
    /// 设置变了；最新值在 AppState 里，处理时再取，免得排队的旧快照盖掉新改动。
    Settings,
    PickWindow(Option<WindowMatch>),
    FocusGame,
    Quit(Sender<()>),
}

// ---------------------------------------------------------------------------
// 给界面的状态快照
// ---------------------------------------------------------------------------

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct WindowView {
    pub title: String,
    pub process: String,
    pub w: u32,
    pub h: u32,
    pub foreground: bool,
    pub pinned: bool,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct CalView {
    pub w: u32,
    pub h: u32,
    pub quality: Quality,
    pub ratio: f32,
    pub source: Source,
    pub rel: RelRect,
    pub accuracy: f32,
    pub created_at: String,
}

impl From<&Stored> for CalView {
    fn from(s: &Stored) -> Self {
        let r = &s.result;
        CalView {
            w: r.client_w,
            h: r.client_h,
            quality: r.quality,
            ratio: r.ratio,
            source: r.source,
            rel: r.rel,
            accuracy: r.accuracy,
            created_at: s.created_at.clone(),
        }
    }
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct CalRunView {
    /// prepare | countdown | sampling | analyzing | done | failed
    pub step: &'static str,
    pub countdown: Option<u32>,
    pub progress: f32,
    pub round: u32,
    pub sampling: Option<RodState>,
    pub frames_in: usize,
    pub frames_out: usize,
    pub error: Option<String>,
    pub result: Option<CalView>,
    /// 候选区在客户区里的比例坐标；预览图是整个客户区，可以直接叠上去。
    pub candidates: Vec<(Source, RelRect)>,
    pub preview: Option<String>,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct SessionView {
    pub catches: u32,
    pub active_ms: u64,
    /// 这一竿已经甩出多久。
    pub out_for_ms: Option<u64>,
    pub avg_bite_ms: Option<u64>,
    /// 因玩家操作让出控制时，再停手多久自动继续。
    pub resume_in_ms: Option<u64>,
}

#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct SignalView {
    pub d_in: f32,
    pub d_out: f32,
    pub rod: Option<RodState>,
    pub audio_db: Option<f32>,
    pub audio_gate_db: Option<f32>,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    pub phase: Phase,
    pub pause_reason: Option<PauseReason>,
    pub last_stop: Option<StopReason>,
    pub mode: Mode,
    pub session: Option<SessionView>,
    pub window: Option<WindowView>,
    pub calibration: Option<CalView>,
    pub calib: Option<CalRunView>,
    pub audio: Option<AudioSource>,
    pub signal: Option<SignalView>,
    /// 没注册上的热键（被其他程序占用）。
    pub hotkey_failed: Vec<String>,
    pub lang: crate::i18n::Lang,
    /// 系统开启了空间音效（Dolby Atmos 等）：游戏的咬钩声录不到，只能改录整机声音。
    pub spatial_sound: bool,
}

impl Status {
    fn initial(s: &Settings) -> Self {
        Status {
            phase: Phase::Idle,
            pause_reason: None,
            last_stop: None,
            mode: s.mode,
            session: None,
            window: None,
            calibration: None,
            calib: None,
            audio: None,
            signal: None,
            hotkey_failed: Vec::new(),
            lang: crate::i18n::current(),
            spatial_sound: false,
        }
    }
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct FeedItem {
    pub at: i64,
    pub event: Event,
}

// ---------------------------------------------------------------------------

#[derive(Clone)]
pub struct ServiceHandle {
    tx: Sender<Cmd>,
    pub status: Arc<Mutex<Status>>,
}

impl ServiceHandle {
    pub fn send(&self, c: Cmd) {
        let _ = self.tx.send(c);
    }
    pub fn snapshot(&self) -> Status {
        self.status.lock().unwrap().clone()
    }
    /// 退出前收尾（结束场次、恢复睡眠）。
    pub fn shutdown(&self) {
        let (tx, rx) = mpsc::channel();
        self.send(Cmd::Quit(tx));
        let _ = rx.recv_timeout(Duration::from_secs(2));
    }
}

pub fn spawn(app: AppHandle, settings: Settings, stats: Arc<Mutex<Stats>>) -> ServiceHandle {
    let (tx, rx) = mpsc::channel();
    let status = Arc::new(Mutex::new(Status::initial(&settings)));
    let st = status.clone();
    std::thread::Builder::new()
        .name("moyu-service".into())
        .spawn(move || {
            let mut svc = Svc::new(app, settings, stats, st);
            svc.run(rx);
        })
        .expect("spawn service");
    ServiceHandle { tx, status }
}

struct AudioRig {
    _cap: AudioCapture,
    rx: Receiver<Vec<f32>>,
    det: BiteAudioDetector,
    level: Option<AudioLevel>,
}

struct Session {
    id: i64,
    /// 只在真的需要时持有，见 `wants_awake`。
    awake: Option<KeepAwake>,
    audio: Option<AudioRig>,
    model: RodModel,
    cal: Stored,
    bite_waits: Vec<u64>,
    last_save: Instant,
    activity: Option<ActivityMonitor>,
    /// 最近一次真人输入距今（毫秒），仅游戏在前台时的输入。
    idle_ms: Option<u64>,
}

enum CalStep {
    Prepare,
    Countdown { until: u64 },
    Sampling(Box<Calibrator>),
    Done(CalView),
    Failed(String),
}

struct CalRun {
    step: CalStep,
    progress: moyu_core::calibrate::CalProgress,
    preview: Option<String>,
    last_preview: Option<Instant>,
    last_in_frame: Option<Grid>,
}

#[derive(Default)]
struct Tracker {
    win: Option<GameWindow>,
    last_scan: Option<Instant>,
}

impl Tracker {
    /// 返回 true 表示之前跟踪的游戏进程退出了。
    fn update(&mut self, pin: Option<&WindowMatch>) -> bool {
        if let Some(w) = &self.win {
            match window::refresh(w.hwnd) {
                Some(nw) if pin.is_none_or(|p| p.process.eq_ignore_ascii_case(&nw.process)) => {
                    self.win = Some(nw);
                    return false;
                }
                _ => {
                    let closed = !window::process_alive(w.pid);
                    tracing::info!("游戏窗口丢失（进程{}）", if closed { "已退出" } else { "仍在" });
                    self.win = None;
                    self.last_scan = None;
                    return closed;
                }
            }
        }
        if self.last_scan.is_none_or(|t| t.elapsed() >= SCAN_EVERY) {
            self.last_scan = Some(Instant::now());
            self.win = match pin {
                Some(p) => window::list_windows()
                    .into_iter()
                    .find(|w| w.process.eq_ignore_ascii_case(&p.process) && w.title == p.title),
                None => window::find_minecraft(),
            };
            if let Some(w) = &self.win {
                tracing::info!("找到游戏窗口：{} · {} · {}x{}", w.title, w.process, w.w, w.h);
            }
        }
        false
    }
}

struct Svc {
    app: AppHandle,
    settings: Settings,
    stats: Arc<Mutex<Stats>>,
    status: Arc<Mutex<Status>>,
    t0: Instant,
    tracker: Tracker,
    cap: ScreenCapture,
    /// 预览截整个窗口，尺寸和识别用的不同：各用一个，免得来回重建位图。
    preview_cap: ScreenCapture,
    engine: Engine,
    session: Option<Session>,
    cal: Option<CalRun>,
    calibration: Option<Stored>,
    closed: bool,
    signal: Option<SignalView>,
    last_emit: Instant,
    dirty: bool,
    /// 后台每隔几秒查一次空间音效，用户在 Windows 里关掉后界面提示马上消失。
    spatial: Arc<AtomicBool>,
    spatial_notified: bool,
}

impl Svc {
    fn new(app: AppHandle, settings: Settings, stats: Arc<Mutex<Stats>>, status: Arc<Mutex<Status>>) -> Self {
        let engine = Engine::new(settings.engine_config(0));
        Svc {
            app,
            settings,
            stats,
            status,
            t0: Instant::now(),
            tracker: Tracker::default(),
            cap: ScreenCapture::new(),
            preview_cap: ScreenCapture::new(),
            engine,
            session: None,
            cal: None,
            calibration: None,
            closed: false,
            signal: None,
            last_emit: Instant::now(),
            dirty: true,
            spatial: watch_spatial_sound(),
            spatial_notified: false,
        }
    }

    fn now(&self) -> u64 {
        self.t0.elapsed().as_millis() as u64
    }

    fn run(&mut self, rx: Receiver<Cmd>) {
        let mut next = Instant::now();
        loop {
            next += TICK;
            if next < Instant::now() {
                next = Instant::now() + TICK; // 落后太多（比如点击阻塞）就别追帧
            }
            while let Ok(cmd) = rx.recv_timeout(next.saturating_duration_since(Instant::now())) {
                if let Cmd::Quit(done) = cmd {
                    let now = self.now();
                    let out = self.engine.stop(now, StopReason::User);
                    self.handle(out);
                    overlay::hide(&self.app);
                    let _ = done.send(());
                    return;
                }
                self.command(cmd);
            }
            self.tick();
        }
    }

    // ---- 命令 ----

    fn command(&mut self, cmd: Cmd) {
        let now = self.now();
        tracing::debug!("命令：{}", cmd_name(&cmd));
        self.dirty = true;
        match cmd {
            Cmd::Hotkey { from_ui } => match self.cal.as_ref().map(|c| &c.step) {
                Some(CalStep::Prepare | CalStep::Failed(_)) => self.cal_countdown(now),
                Some(CalStep::Countdown { .. } | CalStep::Sampling(_)) => self.cal_cancel(t("已取消校准", "Calibration cancelled")),
                Some(CalStep::Done(_)) => {
                    self.cal = None;
                    // 正在钓的场次在打开校准时已转成用户暂停，这里就是接着钓
                    self.start_or_toggle(from_ui);
                }
                None => self.start_or_toggle(from_ui),
            },
            Cmd::Start => {
                if !self.engine.is_running() {
                    self.start_or_toggle(true);
                }
            }
            Cmd::TogglePause => {
                if self.engine.is_running() {
                    self.start_or_toggle(true);
                }
            }
            Cmd::Stop => {
                let out = self.engine.stop(now, StopReason::User);
                self.handle(out);
            }
            Cmd::CalOpen => self.cal_open(),
            Cmd::CalStart => {
                self.focus_game();
                self.cal_countdown(self.now());
            }
            Cmd::CalCancel => {
                if self.cal.is_some() {
                    self.cal_cancel("");
                    self.cal = None;
                }
            }
            Cmd::CalReset => {
                let _ = calib_store::clear();
                self.calibration = None;
            }
            Cmd::ToggleOverlay => self.patch_settings(|s| s.ui.overlay = !s.ui.overlay),
            Cmd::Settings => {
                let s = self.app.state::<crate::AppState>().settings.lock().unwrap().clone();
                let stop_changed = s.auto_stop != self.settings.auto_stop;
                let mode_changed = s.mode != self.settings.mode;
                let takeover_changed =
                    s.advanced.takeover != self.settings.advanced.takeover || s.hotkeys != self.settings.hotkeys;
                self.settings = s;
                if takeover_changed {
                    if let Some(sess) = self.session.as_mut() {
                        sess.activity = None; // 先卸旧钩子（静态状态只能有一份）
                        sess.activity = install_activity(&self.settings);
                    }
                }
                if mode_changed && self.engine.is_running() {
                    let out = self.engine.stop(now, StopReason::User);
                    self.handle(out);
                }
                // 钓鱼途中也马上生效；"到某个时刻"只在改了停止条件时重算，否则过了点会被推到明天
                let mut cfg = self.settings.engine_config(now);
                if self.engine.is_running() && !stop_changed {
                    cfg.auto_stop = self.engine.config().auto_stop;
                }
                self.engine.set_config(cfg);
                if let Some(a) = self.session.as_mut().and_then(|s| s.audio.as_mut()) {
                    a.det.set_sensitivity(self.settings.advanced.bite_sensitivity);
                }
            }
            Cmd::PickWindow(m) => {
                self.settings.advanced.window = m;
                self.tracker = Tracker::default();
            }
            Cmd::FocusGame => self.focus_game(),
            Cmd::Quit(_) => unreachable!(),
        }
    }

    /// 服务线程自己要改设置：在 AppState 的"真身"上改、保存、通知界面。
    fn patch_settings(&mut self, f: impl FnOnce(&mut Settings)) {
        let state = self.app.state::<crate::AppState>();
        let new = {
            let mut cur = state.settings.lock().unwrap();
            f(&mut cur);
            let _ = cur.save();
            cur.clone()
        };
        let _ = self.app.emit("settings-changed", &new);
        self.settings = new;
    }

    /// 空闲 → 开始；运行中 → 暂停/继续。从界面上点的"开始/继续"先切到游戏，
    /// 否则引擎下一帧就会以"不在前台"再暂停。
    fn start_or_toggle(&mut self, from_ui: bool) {
        let running = self.engine.is_running();
        let going = !running || self.engine.pause_reason().is_some_and(|r| !r.auto_resumes());
        if from_ui && going {
            self.focus_game();
        }
        let now = self.now();
        if running {
            let out = self.engine.toggle_pause(now);
            self.handle(out);
        } else {
            self.start(now);
        }
    }

    /// 切到游戏，等它真的到前台（最多 0.4 秒），再刷新窗口信息：最小化时拿不到真实尺寸。
    fn focus_game(&mut self) {
        let Some(h) = self.tracker.win.as_ref().map(|w| w.hwnd) else { return };
        window::focus(h);
        let deadline = Instant::now() + Duration::from_millis(400);
        while !window::is_foreground(h) && Instant::now() < deadline {
            std::thread::sleep(Duration::from_millis(20));
        }
        self.track();
    }

    /// 刷新游戏窗口，并载入当前尺寸对应的校准。
    fn track(&mut self) {
        let before = self.tracker.win.as_ref().map(|w| (w.hwnd, w.w, w.h, w.x, w.y));
        self.closed |= self.tracker.update(self.settings.advanced.window.as_ref());
        let after = self.tracker.win.as_ref().map(|w| (w.hwnd, w.w, w.h, w.x, w.y));
        if before != after {
            self.dirty = true;
        }
        if let Some(w) = &self.tracker.win {
            let matches = self.calibration.as_ref().is_some_and(|c| c.result.client_w == w.w && c.result.client_h == w.h);
            if !matches && w.w > 0 && w.h > 0 {
                if let Some(c) = calib_store::load(w.w, w.h) {
                    self.calibration = Some(c);
                    self.dirty = true;
                }
            }
        }
    }

    fn start(&mut self, now: u64) {
        let Some(w) = self.tracker.win.clone() else {
            let _ = self.app.emit("toast", t("未找到 Minecraft：请先启动游戏，并设为窗口化或无边框模式", "Minecraft not found: open the game first (windowed or borderless)"));
            return;
        };
        let Some(cal) = self.calibration.clone().filter(|c| c.result.client_w == w.w && c.result.client_h == w.h)
        else {
            self.cal_open();
            return;
        };
        let mode = self.settings.mode;
        let id = self.stats.lock().unwrap().begin(mode_str(mode)).unwrap_or(-1);
        let audio = if mode == Mode::Full && self.settings.bite_source == BiteSource::Audio {
            // 空间音效下甩竿/水花走空间音频对象，进程环回几乎录不到；整机环回是渲染后的混音，录得到
            let spatial = moyu_win::audio::spatial_sound_active() == Some(true);
            self.spatial.store(spatial, Ordering::Relaxed);
            if spatial {
                tracing::warn!("系统开启了空间音效，改用整机环回");
                // 开始时人在游戏里看不到界面，发一次系统通知；之后只留界面提示，不反复打扰
                if !std::mem::replace(&mut self.spatial_notified, true) {
                    notify::spatial_sound(&self.app);
                }
            }
            let (tx, rx) = mpsc::channel();
            match AudioCapture::start((!spatial).then_some(w.pid), tx) {
                Ok(cap) => {
                    let det = BiteAudioDetector::new(cap.sample_rate, self.settings.advanced.bite_sensitivity);
                    Some(AudioRig { _cap: cap, rx, det, level: None })
                }
                Err(e) => {
                    tracing::warn!("声音采集失败：{e}");
                    let _ = self.app.emit("toast", t("无法采集游戏声音：本次仅在等待超时后收竿", "Can't capture game audio: this session will only reel in after the max wait"));
                    None
                }
            }
        } else {
            None
        };
        tracing::info!("开始钓鱼：模式 {mode:?}，识别框 {:?}", cal.result.roi_px());
        self.session = Some(Session {
            id,
            awake: Some(KeepAwake::new()),
            audio,
            model: cal.result.model.clone(),
            cal,
            bite_waits: Vec::new(),
            last_save: Instant::now(),
            activity: install_activity(&self.settings),
            idle_ms: None,
        });
        self.engine = Engine::new(self.settings.engine_config(now));
        self.status.lock().unwrap().last_stop = None;
        let out = self.engine.start(now);
        self.handle(out);
    }

    // ---- 每帧 ----

    fn tick(&mut self) {
        let now = self.now();
        self.track();
        if self.cal.is_some() {
            self.tick_cal(now);
        }
        if self.engine.is_running() {
            self.tick_session(now);
        } else {
            self.closed = false;
        }
        self.sync_overlay();
        let running = self.engine.is_running();
        let interval = if running || self.cal.is_some() { 250 } else { 1000 };
        if self.dirty || self.last_emit.elapsed() >= Duration::from_millis(interval) {
            self.publish();
        }
    }

    fn window_obs(&self, cal: &Stored) -> WindowObs {
        match &self.tracker.win {
            None if self.closed => WindowObs::Closed,
            None => WindowObs::Missing,
            Some(w) if w.minimized => WindowObs::NotForeground,
            Some(w) if (w.w, w.h) != (cal.result.client_w, cal.result.client_h) => WindowObs::SizeChanged,
            Some(w) if !window::is_foreground(w.hwnd) => WindowObs::NotForeground,
            Some(_) => WindowObs::Ok,
        }
    }

    fn tick_session(&mut self, now: u64) {
        // 窗口尺寸变了但那个尺寸校准过：直接换模型
        if let (Some(w), Some(s)) = (&self.tracker.win, &mut self.session) {
            if (w.w, w.h) != (s.cal.result.client_w, s.cal.result.client_h) {
                if let Some(c) = self.calibration.as_ref().filter(|c| (c.result.client_w, c.result.client_h) == (w.w, w.h)) {
                    s.model = c.result.model.clone();
                    s.cal = c.clone();
                }
            }
        }
        let Some(cal) = self.session.as_ref().map(|s| s.cal.clone()) else { return };
        let obs_window = self.window_obs(&cal);
        let mut rod = None;
        let mut sig = SignalView::default();
        if matches!(obs_window, WindowObs::Ok) || (!self.settings.advanced.focus_guard && obs_window == WindowObs::NotForeground) {
            let w = self.tracker.win.as_ref().unwrap();
            let (rx, ry, rw, rh) = cal.result.roi_px();
            if let Ok(img) = self.cap.grab(w.x + rx as i32, w.y + ry as i32, rw, rh) {
                let g = img.to_grid(cal.result.k as usize);
                let s = self.session.as_mut().unwrap();
                let c = s.model.classify_and_adapt(&g);
                rod = Some(c.state);
                sig.d_in = c.d_in;
                sig.d_out = c.d_out;
                sig.rod = Some(c.state);
            }
        }
        let mut bite = false;
        if let Some(a) = self.session.as_mut().and_then(|s| s.audio.as_mut()) {
            while let Ok(chunk) = a.rx.try_recv() {
                for l in a.det.push(&chunk) {
                    bite |= l.onset;
                    a.level = Some(l);
                }
            }
            if let Some(l) = a.level {
                sig.audio_db = Some(l.level_db);
                sig.audio_gate_db = Some(l.gate_db).filter(|g| g.is_finite());
            }
        }
        self.signal = Some(sig);
        let user_active = self.poll_takeover();
        let out = self.engine.tick(Observation { now_ms: now, window: obs_window, rod, bite, user_active });
        self.handle(out);
        let awake = wants_awake(self.engine.pause_reason());
        if let Some(s) = self.session.as_mut() {
            if awake != s.awake.is_some() {
                s.awake = awake.then(KeepAwake::new);
            }
            if s.last_save.elapsed() > Duration::from_secs(10) {
                s.last_save = Instant::now();
                let _ = self.stats.lock().unwrap().progress(s.id, self.engine.catches(), self.engine.active_ms());
            }
        }
    }

    /// 玩家最近是否在操作游戏。
    fn poll_takeover(&mut self) -> bool {
        let idle_limit = self.settings.advanced.takeover_idle_s * 1000;
        let target = self.tracker.win.as_ref().map(|w| w.hwnd);
        let Some(s) = self.session.as_mut() else { return false };
        let Some(mon) = &s.activity else {
            s.idle_ms = None;
            return false;
        };
        mon.set_target(target);
        let last = mon.last_input();
        let was = s.idle_ms.is_some_and(|ms| ms < idle_limit);
        s.idle_ms = last.map(|(ago, _)| ago.as_millis() as u64);
        let active = s.idle_ms.is_some_and(|ms| ms < idle_limit);
        if active && !was {
            tracing::info!("检测到玩家操作（{}），让出控制", last.map_or("?", |(_, k)| k.label()));
        }
        active
    }

    fn click(&self) {
        let fg = self.tracker.win.as_ref().is_some_and(|w| window::is_foreground(w.hwnd));
        if fg || !self.settings.advanced.focus_guard {
            moyu_win::input::right_click(self.settings.advanced.click_hold_ms);
        } else {
            tracing::warn!("游戏不在前台，跳过点击");
        }
    }

    fn handle(&mut self, outs: Vec<Output>) {
        for o in outs {
            match o {
                Output::Click => self.click(),
                Output::Event(ev) => self.on_event(ev),
            }
        }
    }

    fn on_event(&mut self, ev: Event) {
        self.dirty = true;
        let sid = self.session.as_ref().map(|s| s.id);
        let record = |kind: &str, data: serde_json::Value, stats: &Arc<Mutex<Stats>>| {
            if let Some(id) = sid {
                if let Err(e) = stats.lock().unwrap().event(id, kind, &data) {
                    tracing::warn!("写统计失败：{e}");
                }
            }
        };
        match &ev {
            Event::Started | Event::Phase { .. } => {}
            Event::Cast => {
                // 用这次甩竿声的音量给咬钩判定定绝对门槛（跟着游戏音量走）
                if let Some(a) = self.session.as_mut().and_then(|s| s.audio.as_mut()) {
                    a.det.note_cast();
                }
                record("cast", serde_json::json!({}), &self.stats)
            }
            Event::Reel { cause } => record("reel", serde_json::json!({ "cause": cause }), &self.stats),
            Event::CastFailed { consecutive } => {
                record("castFailed", serde_json::json!({ "consecutive": consecutive }), &self.stats)
            }
            Event::Empty { waited_ms } => record("empty", serde_json::json!({ "waitedMs": waited_ms }), &self.stats),
            Event::Bounced { out_ms } => record("bounced", serde_json::json!({ "outMs": out_ms }), &self.stats),
            Event::Lagged { in_ms, count } => {
                if *count == 1 {
                    tracing::info!("甩竿画面回跳（服务器延迟），收回持续 {in_ms} ms");
                }
                record("lagged", serde_json::json!({ "inMs": in_ms }), &self.stats)
            }
            Event::Catch { bite_wait_ms, total } => {
                record("catch", serde_json::json!({ "biteWaitMs": bite_wait_ms }), &self.stats);
                if let Some(s) = self.session.as_mut() {
                    s.bite_waits.push(*bite_wait_ms);
                    let _ = self.stats.lock().unwrap().progress(s.id, *total, self.engine.active_ms());
                }
            }
            Event::Paused { reason } => {
                record("pause", serde_json::json!({ "reason": reason }), &self.stats);
                if matches!(reason, PauseReason::CastFailed | PauseReason::RodUnknown) && self.settings.notify.on_error {
                    notify::pause(&self.app, *reason, &self.settings.hotkeys.toggle);
                }
            }
            Event::Resumed => record("resume", serde_json::json!({}), &self.stats),
            Event::Stopped { reason, catches, active_ms } => {
                record("stop", serde_json::json!({ "reason": reason }), &self.stats);
                if let Some(s) = self.session.take() {
                    let _ = self.stats.lock().unwrap().end(s.id, *catches, *active_ms, &format!("{reason:?}"));
                    let avg = avg(&s.bite_waits);
                    if *reason != StopReason::User && self.settings.notify.on_stop {
                        notify::stopped(&self.app, *reason, *catches, *active_ms, avg);
                    }
                }
                tracing::info!("结束钓鱼：{reason:?}，{catches} 条，{} 秒", active_ms / 1000);
                self.status.lock().unwrap().last_stop = Some(*reason);
                self.signal = None;
            }
        }
        if !matches!(ev, Event::Phase { .. } | Event::Started) {
            let _ = self.app.emit("engine-event", FeedItem { at: chrono::Local::now().timestamp_millis(), event: ev });
        }
    }

    // ---- 校准 ----

    fn cal_open(&mut self) {
        if !matches!(self.cal.as_ref().map(|c| &c.step), Some(CalStep::Countdown { .. } | CalStep::Sampling(_))) {
            self.cal = Some(CalRun {
                step: CalStep::Prepare,
                progress: Default::default(),
                preview: None,
                last_preview: None,
                last_in_frame: None,
            });
        }
        // 正在钓的场次转成用户暂停：自动暂停会在切回游戏时自己恢复，和试甩抢着点右键
        let out = self.engine.hold(self.now());
        self.handle(out);
        let _ = self.app.emit("navigate", "calibrate");
        self.dirty = true;
    }

    fn cal_countdown(&mut self, now: u64) {
        if self.cal.is_none() {
            self.cal_open();
        }
        // 首次使用：先在主窗口里选好模式（浮层会提示），免得没有钓鱼机的人用钓鱼机模式开钓
        if !self.settings.mode_chosen {
            return;
        }
        let out = self.engine.hold(now);
        self.handle(out);
        if let Some(c) = self.cal.as_mut() {
            c.step = CalStep::Countdown { until: now + COUNTDOWN_MS };
            c.progress = Default::default();
        }
    }

    fn cal_cancel(&mut self, why: &str) {
        if let Some(c) = self.cal.as_mut() {
            c.step = if why.is_empty() { CalStep::Prepare } else { CalStep::Failed(why.into()) };
        }
    }

    /// 给人看的预览：整个游戏窗口，比例和玩家看到的一致。识别只用 `union_grid` 那一块。
    fn preview_grid(&mut self) -> Option<Grid> {
        let w = self.tracker.win.as_ref()?;
        let img = self.preview_cap.grab(w.x, w.y, w.w, w.h).ok()?;
        Some(img.to_grid(moyu_core::image::analysis_scale(w.w) as usize))
    }

    fn union_grid(&mut self, geom: &Geometry) -> Option<Grid> {
        let w = self.tracker.win.as_ref()?;
        let (ux, uy, uw, uh) = geom.union.to_px(geom.k);
        let img = self.cap.grab(w.x + ux as i32, w.y + uy as i32, uw, uh).ok()?;
        Some(img.to_grid(geom.k as usize))
    }

    fn tick_cal(&mut self, now: u64) {
        let fg = self.tracker.win.as_ref().is_some_and(|w| !w.minimized && window::is_foreground(w.hwnd));
        let size = self.tracker.win.as_ref().map(|w| (w.w, w.h));
        let Some(mut run) = self.cal.take() else { return };
        let mut want_preview = false;
        let mut analyze = false;
        match &mut run.step {
            CalStep::Prepare | CalStep::Done(_) | CalStep::Failed(_) => {
                want_preview = fg;
            }
            CalStep::Countdown { until } => {
                if now >= *until {
                    run.step = match (fg, size) {
                        (true, Some((w, h))) if w >= 320 && h >= 200 => {
                            tracing::info!("开始校准：{w}x{h}");
                            CalStep::Sampling(Box::new(Calibrator::new(w, h)))
                        }
                        (_, None) => CalStep::Failed(t("未找到 Minecraft", "Minecraft not found").into()),
                        (_, Some(_)) => {
                            tracing::info!("倒计时结束时游戏不在前台或窗口太小，校准取消");
                            let key = &self.settings.hotkeys.toggle;
                            CalStep::Failed(if crate::i18n::is_en() {
                                format!("Switch back to the game first, then press {key}")
                            } else {
                                format!("请先切回游戏，再按 {key}")
                            })
                        }
                    };
                }
            }
            CalStep::Sampling(c) => {
                if !fg || size != Some((c.geom.client_w, c.geom.client_h)) {
                    run.step = CalStep::Failed(t("校准期间切换了窗口或改变了窗口尺寸，已中止", "Calibration stopped: the game lost focus or the window was resized").into());
                } else {
                    let geom = c.geom.clone();
                    let frame = self.union_grid(&geom);
                    if let Some(f) = &frame {
                        if c.progress().sampling == Some(RodState::In) {
                            run.last_in_frame = Some(f.clone());
                        }
                    }
                    let outs = c.tick(now, frame);
                    for o in outs {
                        match o {
                            CalOutput::Click => {
                                moyu_win::input::right_click(self.settings.advanced.click_hold_ms);
                            }
                            CalOutput::Progress(p) => run.progress = p,
                        }
                    }
                    analyze = c.is_done();
                    want_preview = !analyze;
                }
            }
        }
        if analyze {
            // 分析要几百毫秒：先把"分析中"推给界面
            self.cal = Some(clone_run_meta(&run));
            self.publish_with_step("analyzing");
            self.cal = None;
            let res = match &run.step {
                CalStep::Sampling(c) => c.finish(),
                _ => unreachable!(),
            };
            run.step = match res {
                Ok(res) => match calib_store::save(&res, run.last_in_frame.as_ref()) {
                    Ok(stored) => {
                        tracing::info!("校准完成：{:?} {:?} 区分度 {:.1}", res.source, res.roi_px(), res.ratio);
                        let view = CalView::from(&stored);
                        // 钓到一半重新校准：本场马上换用新结果（尺寸没变时 tick_session 不会换）
                        if let Some(s) = self.session.as_mut() {
                            s.model = stored.result.model.clone();
                            s.cal = stored.clone();
                        }
                        self.calibration = Some(stored);
                        if !self.settings.onboarded {
                            self.patch_settings(|s| s.onboarded = true);
                        }
                        CalStep::Done(view)
                    }
                    Err(e) => CalStep::Failed(format!("{}{e}", t("保存校准失败：", "Couldn't save calibration: "))),
                },
                Err(e) => {
                    tracing::info!("校准失败：{e:?}");
                    CalStep::Failed(cal_error_text(&e).into())
                }
            };
        }
        if want_preview && run.last_preview.is_none_or(|t| t.elapsed() > PREVIEW_EVERY) {
            if let Some(f) = self.preview_grid() {
                run.preview = calib_store::data_url(&f);
            }
            run.last_preview = Some(Instant::now());
        }
        self.cal = Some(run);
    }

    // ---- 浮层 / 状态推送 ----

    fn sync_overlay(&mut self) {
        // 校准的每一步都显示：人在游戏里看不到主窗口，准备 / 成功 / 失败都得在这里说
        let active = self.engine.is_running() || self.cal.is_some();
        let target = self.tracker.win.as_ref().filter(|w| !w.minimized && window::is_foreground(w.hwnd));
        let show = self.settings.ui.overlay && active && target.is_some();
        let debug = self.settings.advanced.debug_overlay;
        overlay::sync(&self.app, show.then(|| target.unwrap()), debug);
    }

    fn build_status(&self) -> Status {
        let now = self.now();
        let win = self.tracker.win.as_ref();
        let calibration = self
            .calibration
            .as_ref()
            .filter(|c| win.is_none_or(|w| (c.result.client_w, c.result.client_h) == (w.w, w.h)))
            .map(CalView::from);
        let calib = self.cal.as_ref().map(|c| {
            let geom = win.map(|w| Geometry::new(w.w, w.h));
            let (step, countdown, error, result) = match &c.step {
                CalStep::Prepare => ("prepare", None, None, None),
                CalStep::Countdown { until } => {
                    ("countdown", Some(((until.saturating_sub(now)) as f32 / 1000.0).ceil() as u32), None, None)
                }
                CalStep::Sampling(_) => ("sampling", None, None, None),
                CalStep::Done(v) => ("done", None, None, Some(v.clone())),
                CalStep::Failed(e) => ("failed", None, Some(e.clone()), None),
            };
            CalRunView {
                step,
                countdown,
                progress: c.progress.progress,
                round: c.progress.round.max(1),
                sampling: c.progress.sampling,
                frames_in: c.progress.frames_in,
                frames_out: c.progress.frames_out,
                error,
                result,
                candidates: geom
                    .as_ref()
                    .map(|g| g.candidates.iter().map(|(s, r)| (*s, RelRect::from_cells(*r, g.grid_w, g.grid_h))).collect())
                    .unwrap_or_default(),
                preview: c.preview.clone(),
            }
        });
        let session = self.session.as_ref().map(|s| SessionView {
            catches: self.engine.catches(),
            active_ms: self.engine.active_ms(),
            out_for_ms: self.engine.out_since().map(|t| now.saturating_sub(t)),
            avg_bite_ms: avg(&s.bite_waits),
            resume_in_ms: (self.engine.pause_reason() == Some(PauseReason::UserActive))
                .then(|| (self.settings.advanced.takeover_idle_s * 1000).saturating_sub(s.idle_ms.unwrap_or(0))),
        });
        let last_stop = self.status.lock().unwrap().last_stop;
        Status {
            phase: self.engine.phase(),
            pause_reason: self.engine.pause_reason(),
            last_stop,
            mode: self.settings.mode,
            session,
            window: win.map(|w| WindowView {
                title: w.title.clone(),
                process: w.process.clone(),
                w: w.w,
                h: w.h,
                foreground: window::is_foreground(w.hwnd),
                pinned: self.settings.advanced.window.is_some(),
            }),
            calibration,
            calib,
            audio: self.session.as_ref().and_then(|s| s.audio.as_ref().map(|a| a._cap.source)),
            signal: self.signal.clone(),
            hotkey_failed: crate::hotkeys::failed(),
            lang: crate::i18n::current(),
            spatial_sound: self.spatial.load(Ordering::Relaxed),
        }
    }

    fn publish(&mut self) {
        let st = self.build_status();
        tray::update(&self.app, st.phase, st.pause_reason, self.engine.is_running(), &self.settings.hotkeys.toggle);
        *self.status.lock().unwrap() = st.clone();
        let _ = self.app.emit("status", st);
        self.last_emit = Instant::now();
        self.dirty = false;
    }

    fn publish_with_step(&mut self, step: &'static str) {
        let mut st = self.build_status();
        if let Some(c) = st.calib.as_mut() {
            c.step = step;
            c.progress = 1.0;
        }
        let _ = self.app.emit("status", st);
    }
}

fn clone_run_meta(r: &CalRun) -> CalRun {
    CalRun {
        step: CalStep::Prepare,
        progress: r.progress.clone(),
        preview: r.preview.clone(),
        last_preview: r.last_preview,
        last_in_frame: None,
    }
}

fn cmd_name(c: &Cmd) -> &'static str {
    match c {
        Cmd::Hotkey { .. } => "hotkey",
        Cmd::Start => "start",
        Cmd::TogglePause => "togglePause",
        Cmd::Stop => "stop",
        Cmd::CalOpen => "calOpen",
        Cmd::CalStart => "calStart",
        Cmd::CalCancel => "calCancel",
        Cmd::CalReset => "calReset",
        Cmd::ToggleOverlay => "toggleOverlay",
        Cmd::Settings => "settings",
        Cmd::PickWindow(_) => "pickWindow",
        Cmd::FocusGame => "focusGame",
        Cmd::Quit(_) => "quit",
    }
}

fn install_activity(s: &Settings) -> Option<ActivityMonitor> {
    if !s.advanced.takeover {
        return None;
    }
    let mut ignore = activity::hotkey_vks(&s.hotkeys.toggle);
    ignore.extend(activity::hotkey_vks(&s.hotkeys.overlay));
    match ActivityMonitor::install(&ignore) {
        Ok(m) => Some(m),
        Err(e) => {
            tracing::warn!("接管检测不可用：{e}");
            None
        }
    }
}

/// 要等人来处理的暂停（手动暂停、切出游戏等）不再拦着电脑睡眠；
/// 会自己恢复的短暂停（玩家在操作、一时认不出竿）继续保持唤醒。
fn wants_awake(pause: Option<PauseReason>) -> bool {
    matches!(pause, None | Some(PauseReason::UserActive | PauseReason::RodUnknown))
}

fn avg(v: &[u64]) -> Option<u64> {
    (!v.is_empty()).then(|| v.iter().sum::<u64>() / v.len() as u64)
}

pub fn mode_str(m: Mode) -> &'static str {
    match m {
        Mode::RodOnly => "rodOnly",
        Mode::Full => "full",
    }
}

/// 后台线程每 3 秒查一次默认输出设备的空间音效。
fn watch_spatial_sound() -> Arc<AtomicBool> {
    let flag = Arc::new(AtomicBool::new(false));
    let f = flag.clone();
    let _ = std::thread::Builder::new().name("spatial-sound".into()).spawn(move || loop {
        if let Some(on) = moyu_win::audio::spatial_sound_active() {
            f.store(on, Ordering::Relaxed);
        }
        std::thread::sleep(Duration::from_secs(3));
    });
    flag
}

fn cal_error_text(e: &CalError) -> &'static str {
    match e {
        CalError::NotEnoughSamples => t("采集的画面不足，请保持游戏在前台", "Not enough frames captured: keep the game in the foreground"),
        CalError::NoSignal => t(
            "抛竿前后画面几乎没有变化，手持物品可能不是鱼竿，或前方没有水面",
            "Casting barely changed the picture: you may not be holding a fishing rod, or there's no water in front of you",
        ),
        CalError::Inconsistent => t(
            "两轮试抛结果不一致，请勿移动鼠标或角色，然后重试",
            "The two test casts didn't match: keep the mouse still, stay in place and try again",
        ),
    }
}
