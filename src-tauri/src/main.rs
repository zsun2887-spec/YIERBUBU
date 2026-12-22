#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use tauri::Manager;

mod desktop;
#[cfg(windows)]
mod pet_input;

fn main() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ));

    builder
        .setup(desktop::setup)
        .invoke_handler(tauri::generate_handler![
            desktop::get_settings,
            desktop::set_click_through,
            desktop::set_autostart,
            desktop::set_scale,
            desktop::start_pet_dragging,
        ])
        .on_window_event(|window, event| {
            if window.label() == "main" {
                match event {
                    tauri::WindowEvent::Moved(position) => {
                        desktop::remember_position(window.app_handle(), *position);
                    }
                    tauri::WindowEvent::CloseRequested { api, .. } => {
                        // Background run: closing hides to tray instead of quitting.
                        api.prevent_close();
                        desktop::hide_main(window.app_handle());
                    }
                    _ => {}
                }
            }
            if window.label() == "settings" {
                if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("failed to run bear pet");
}
