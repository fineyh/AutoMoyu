//! 全局热键（底层同样是 RegisterHotKey，游戏聚焦时也能收到）。

use std::sync::Mutex;

use tauri::{AppHandle, Manager};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

use crate::i18n::{is_en, t};
use crate::service::Cmd;
use crate::settings::Hotkeys;
use crate::AppState;

#[derive(Default)]
struct Current {
    toggle: Option<Shortcut>,
    overlay: Option<Shortcut>,
    /// 没注册上的热键名，界面据此提示换一个。
    failed: Vec<String>,
}

static CURRENT: Mutex<Current> = Mutex::new(Current { toggle: None, overlay: None, failed: Vec::new() });

fn same(keys: &Hotkeys) -> bool {
    keys.toggle.parse::<Shortcut>().ok().is_some_and(|a| keys.overlay.parse::<Shortcut>().ok() == Some(a))
}

/// 新改的热键里第一个没注册上的。没动过的那个被占用不算：不能因为它拦着用户改另一个。
fn rejected<'a>(old: &Hotkeys, new: &'a Hotkeys, failed: &[String]) -> Option<&'a str> {
    [(&old.toggle, &new.toggle), (&old.overlay, &new.overlay)]
        .into_iter()
        .find(|(o, n)| o != n && failed.contains(n))
        .map(|(_, n)| n.as_str())
}

/// 用户改了热键：新键用不了就换回旧的，并返回给用户看的原因。
pub fn change(app: &AppHandle, old: &Hotkeys, new: &Hotkeys) -> Result<(), String> {
    if same(new) {
        return Err(t("两个热键不能相同", "The two hotkeys must be different").into());
    }
    let failed = register(app, new);
    let Some(k) = rejected(old, new, &failed) else { return Ok(()) };
    register(app, old);
    Err(if is_en() {
        format!("{k} is used by another app. Choose a different key.")
    } else {
        format!("{k} 已被其他程序占用，请更换按键")
    })
}

/// 两个热键各注册各的：一个被占用不影响另一个。返回没注册上的。
pub fn register(app: &AppHandle, keys: &Hotkeys) -> Vec<String> {
    let gs = app.global_shortcut();
    let _ = gs.unregister_all();
    let mut failed = Vec::new();
    let mut one = |name: &str| -> Option<Shortcut> {
        let r = name.parse::<Shortcut>().map_err(|e| e.to_string()).and_then(|s| gs.register(s).map(|_| s).map_err(|e| e.to_string()));
        match r {
            Ok(s) => Some(s),
            Err(e) => {
                tracing::warn!("热键 {name} 注册失败：{e}");
                failed.push(name.to_string());
                None
            }
        }
    };
    let (toggle, overlay) = (one(&keys.toggle), one(&keys.overlay));
    *CURRENT.lock().unwrap() = Current { toggle, overlay, failed: failed.clone() };
    failed
}

/// 录制新热键时先放开旧的，否则按到旧热键会直接开始钓鱼，界面也收不到按键。
pub fn suspend(app: &AppHandle) {
    let _ = app.global_shortcut().unregister_all();
}

pub fn failed() -> Vec<String> {
    CURRENT.lock().unwrap().failed.clone()
}

pub fn handle(app: &AppHandle, sc: &Shortcut, state: ShortcutState) {
    if state != ShortcutState::Pressed {
        return;
    }
    let (is_toggle, is_overlay) = {
        let c = CURRENT.lock().unwrap();
        (c.toggle.as_ref() == Some(sc), c.overlay.as_ref() == Some(sc))
    };
    let Some(svc) = app.state::<AppState>().service.get().cloned() else { return };
    if is_toggle {
        svc.send(Cmd::Hotkey { from_ui: false });
    } else if is_overlay {
        svc.send(Cmd::ToggleOverlay);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn keys(toggle: &str, overlay: &str) -> Hotkeys {
        Hotkeys { toggle: toggle.into(), overlay: overlay.into() }
    }

    #[test]
    fn a_taken_key_does_not_block_changing_the_other() {
        let f6 = vec!["F6".to_string()];
        assert_eq!(rejected(&keys("F6", "F7"), &keys("F6", "F9"), &f6), None);
        assert_eq!(rejected(&keys("F8", "F7"), &keys("F6", "F7"), &f6), Some("F6"));
        assert!(same(&keys("F6", "F6")) && !same(&keys("F6", "F7")));
    }
}
