// Minimal desktop shell: tray, click-through, autostart, scale, position.
// Learned from upstream desktop.rs (4381 lines) — only the skeleton kept.
use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tauri::menu::{CheckMenuItem, MenuBuilder, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{App, AppHandle, LogicalSize, Manager, PhysicalPosition, State, WebviewWindow};
use tauri_plugin_autostart::ManagerExt;

pub const BASE_WIDTH: f64 = 420.0;
pub const BASE_HEIGHT: f64 = 350.0;

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    pub scale: f64,
    pub click_through: bool,
    pub autostart: bool,
    pub pos_x: Option<i32>,
    pub pos_y: Option<i32>,
}

impl Default for Settings {
    fn default() -> Self {
        Self { scale: 1.0, click_through: false, autostart: false, pos_x: None, pos_y: None }
    }
}

pub struct Desktop {
    settings: Mutex<Settings>,
    input_enabled: AtomicBool,
    click_through_item: Mutex<Option<CheckMenuItem<tauri::Wry>>>,
}

impl Desktop {
    pub fn input_enabled(&self) -> bool {
        self.input_enabled.load(Ordering::Relaxed)
    }
    fn settings(&self) -> Settings {
        self.settings.lock().unwrap().clone()
    }
    fn update<F: FnOnce(&mut Settings)>(&self, app: &AppHandle, f: F) -> Settings {
        let next = {
            let mut guard = self.settings.lock().unwrap();
            f(&mut guard);
            guard.clone()
        };
        save_settings(app, &next);
        next
    }
}

fn settings_path(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_config_dir().ok().map(|d| d.join("bear-pet-settings.json"))
}

fn load_settings(app: &AppHandle) -> Settings {
    settings_path(app)
        .and_then(|p| fs::read_to_string(p).ok())
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

fn save_settings(app: &AppHandle, settings: &Settings) {
    if let Some(path) = settings_path(app) {
        if let Some(dir) = path.parent() {
            let _ = fs::create_dir_all(dir);
        }
        if let Ok(json) = serde_json::to_string_pretty(settings) {
            let _ = fs::write(path, json);
        }
    }
}

fn main_window(app: &AppHandle) -> Option<WebviewWindow> {
    app.get_webview_window("main")
}

fn apply_scale(app: &AppHandle, scale: f64) {
    if let Some(window) = main_window(app) {
        let _ = window.set_size(LogicalSize::new(BASE_WIDTH * scale, BASE_HEIGHT * scale));
    }
}

fn apply_click_through(app: &AppHandle, enabled: bool) {
    if let Some(window) = main_window(app) {
        let _ = window.set_ignore_cursor_events(enabled);
    }
    let desktop = app.state::<Desktop>();
    if let Some(item) = desktop.click_through_item.lock().unwrap().as_ref() {
        let _ = item.set_checked(enabled);
    }
}

fn show_main(app: &AppHandle) {
    if let Some(window) = main_window(app) {
        let _ = window.show();
        let _ = window.set_focus();
    }
}

fn toggle_main(app: &AppHandle) {
    if let Some(window) = main_window(app) {
        if window.is_visible().unwrap_or(false) {
            let _ = window.hide();
        } else {
            show_main(app);
        }
    }
}

fn show_settings(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("settings") {
        let _ = window.show();
        let _ = window.set_focus();
    }
}

pub fn setup(app: &mut App) -> Result<(), Box<dyn std::error::Error>> {
    let settings = load_settings(app.handle());
    let desktop = Desktop {
        settings: Mutex::new(settings.clone()),
        input_enabled: AtomicBool::new(true),
        click_through_item: Mutex::new(None),
    };
    app.manage(desktop);

    // Main window is created here (create:false in config) so scale/position/
    // click-through from saved settings apply before first paint.
    let window = tauri::WebviewWindowBuilder::from_config(
        app.handle(),
        &app.config().app.windows[0],
    )?
    .inner_size(BASE_WIDTH * settings.scale, BASE_HEIGHT * settings.scale)
    .build()?;
    if let (Some(x), Some(y)) = (settings.pos_x, settings.pos_y) {
        let _ = window.set_position(PhysicalPosition::new(x, y));
    }
    let _ = window.set_ignore_cursor_events(settings.click_through);
    let _ = window.show();

    // Tray: show/hide, click-through toggle, settings, quit.
    let toggle = MenuItem::with_id(app, "toggle", "显示 / 隐藏小熊", true, None::<&str>)?;
    let click_through = CheckMenuItem::with_id(
        app, "click-through", "鼠标穿透", true, settings.click_through, None::<&str>,
    )?;
    let settings_item = MenuItem::with_id(app, "settings", "设置…", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "退出", true, None::<&str>)?;
    let menu = MenuBuilder::new(app)
        .items(&[&toggle, &click_through, &settings_item, &quit])
        .build()?;
    app.state::<Desktop>()
        .click_through_item
        .lock()
        .unwrap()
        .replace(click_through);

    let icon = app.default_window_icon().cloned();
    let mut tray = TrayIconBuilder::with_id("pet-tray")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .tooltip("小熊桌宠")
        .on_menu_event(|app, event| match event.id().as_ref() {
            "toggle" => toggle_main(app),
            "click-through" => {
                let desktop = app.state::<Desktop>();
                let enabled = !desktop.settings().click_through;
                desktop.update(app, |s| s.click_through = enabled);
                apply_click_through(app, enabled);
            }
            "settings" => show_settings(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                toggle_main(tray.app_handle());
            }
        });
    if let Some(icon) = icon {
        tray = tray.icon(icon);
    }
    tray.build(app)?;

    #[cfg(windows)]
    {
        let input = crate::pet_input::PetInput::start(app.handle().clone())?;
        app.manage(input);
    }
    Ok(())
}

pub fn remember_position(app: &AppHandle, at: PhysicalPosition<i32>) {
    let desktop = app.state::<Desktop>();
    desktop.update(app, |s| {
        s.pos_x = Some(at.x);
        s.pos_y = Some(at.y);
    });
}

pub fn hide_main(app: &AppHandle) {
    if let Some(window) = main_window(app) {
        let _ = window.hide(); // background run: close hides to tray
    }
}

// --- commands -------------------------------------------------------------
#[tauri::command]
pub fn get_settings(app: AppHandle, desktop: State<'_, Desktop>) -> Settings {
    let mut settings = desktop.settings();
    settings.autostart = app.autolaunch().is_enabled().unwrap_or(settings.autostart);
    settings
}

#[tauri::command]
pub fn set_click_through(app: AppHandle, desktop: State<'_, Desktop>, enabled: bool) -> bool {
    desktop.update(&app, |s| s.click_through = enabled);
    apply_click_through(&app, enabled);
    enabled
}

#[tauri::command]
pub fn set_autostart(app: AppHandle, desktop: State<'_, Desktop>, enabled: bool) -> Result<bool, String> {
    let manager = app.autolaunch();
    if enabled {
        manager.enable().map_err(|e| e.to_string())?;
    } else {
        manager.disable().map_err(|e| e.to_string())?;
    }
    desktop.update(&app, |s| s.autostart = enabled);
    Ok(enabled)
}

#[tauri::command]
pub fn set_scale(app: AppHandle, desktop: State<'_, Desktop>, scale: f64) -> f64 {
    let scale = scale.clamp(0.6, 1.6);
    desktop.update(&app, |s| s.scale = scale);
    apply_scale(&app, scale);
    scale
}

#[tauri::command]
pub fn start_pet_dragging(window: WebviewWindow) -> Result<(), String> {
    window.start_dragging().map_err(|e| e.to_string())
}
