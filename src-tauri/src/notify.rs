//! 系统通知：只在需要人的时候发。

use moyu_core::engine::{PauseReason, StopReason};
use tauri::AppHandle;
use tauri_plugin_notification::NotificationExt;

use crate::i18n::{is_en, t};

fn send(app: &AppHandle, title: &str, body: &str) {
    if let Err(e) = app.notification().builder().title(title).body(body).show() {
        tracing::warn!("发通知失败：{e}");
    }
}

pub fn fmt_duration(ms: u64) -> String {
    let s = ms / 1000;
    if s >= 3600 {
        format!("{}:{:02}:{:02}", s / 3600, s / 60 % 60, s % 60)
    } else {
        format!("{}:{:02}", s / 60, s % 60)
    }
}

pub fn stopped(app: &AppHandle, reason: StopReason, catches: u32, active_ms: u64, avg_bite: Option<u64>) {
    let title = match reason {
        StopReason::GameClosed => t("Minecraft 已关闭，本次钓鱼结束", "Minecraft closed, session ended").to_string(),
        StopReason::Catches if is_en() => format!("Stopped: caught {catches} fish"),
        StopReason::Catches => format!("已停止：已钓获 {catches} 条"),
        StopReason::Duration => t("已停止：已达到设定时长", "Stopped: time limit reached").to_string(),
        StopReason::Deadline => t("已停止：已到设定时刻", "Stopped: scheduled stop time").to_string(),
        StopReason::User => return,
    };
    let dur = fmt_duration(active_ms);
    let mut body = if is_en() { format!("{catches} fish · {dur}") } else { format!("本次 {catches} 条 · 用时 {dur}") };
    if let Some(a) = avg_bite {
        let s = a as f64 / 1000.0;
        body.push_str(&if is_en() { format!(" · avg bite {s:.1} s") } else { format!(" · 平均上钩 {s:.1} 秒") });
    }
    send(app, &title, &body);
}

pub fn pause(app: &AppHandle, reason: PauseReason, key: &str) {
    let (title, body) = match reason {
        PauseReason::CastFailed => (
            t("已暂停：抛竿失败", "Paused: the cast didn't go out"),
            if is_en() {
                format!("You may not be holding a fishing rod, or there's no water ahead. Fix it, then press {key} to resume.")
            } else {
                format!("手持物品可能不是鱼竿，或前方没有水面。检查后按 {key} 继续。")
            },
        ),
        PauseReason::RodUnknown => (
            t("已暂停：无法识别鱼竿", "Paused: can't recognise the rod"),
            t(
                "可能是打开了菜单或鱼竿已损坏。画面恢复后自动继续。",
                "A menu may be open, or the rod broke. It resumes automatically once the view is back.",
            )
            .to_string(),
        ),
        _ => return,
    };
    send(app, title, &body);
}

/// 第一次关窗口时说一声还在托盘里，免得以为已经退出。
pub fn in_tray(app: &AppHandle) {
    send(
        app,
        t("AutoMoyu 仍在运行", "AutoMoyu is still running"),
        t(
            "已最小化到系统托盘，点击托盘图标可重新打开。如需关闭窗口时直接退出，可在设置中更改。",
            "It moved to the system tray; click the tray icon to reopen it. You can make closing quit the app in Settings.",
        ),
    );
}

/// 系统开启了空间音效：进程环回录不到游戏的 3D 音效，本次改录整机声音。只在开始钓鱼时发一次。
pub fn spatial_sound(app: &AppHandle) {
    send(
        app,
        t("系统已开启空间音效", "Spatial sound is on"),
        t(
            "空间音效（如 Dolby Atmos）会影响咬钩识别。本次将采集系统整体声音，其他软件的声音可能导致误收竿。建议在 Windows 声音设置中将“空间音效”设为“关闭”。",
            "Spatial sound (such as Dolby Atmos) interferes with bite detection. This session listens to all system audio, so sounds from other apps may cause false reels. We recommend setting Spatial sound to Off in Windows sound settings.",
        ),
    );
}
