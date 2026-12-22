// Global input hook (upstream pet_input, Windows Raw Input).
// Only reports key codes, relative mouse deltas and button state —
// never records typed content.
use serde::Serialize;
use tauri::{AppHandle, Emitter, EventTarget};

#[cfg(windows)]
mod windows;
#[cfg(windows)]
pub use self::windows::PetInput;

#[derive(Clone, Copy, Serialize)]
#[serde(rename_all = "camelCase")]
enum MouseButton {
    Left,
    Right,
    Middle,
}

#[derive(Clone, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
enum PetAction {
    #[cfg(windows)]
    BackgroundKey { code: String, down: bool },
    Mouse { dx: f64, dy: f64 },
    MouseButton { button: MouseButton, down: bool },
    Activity,
    Reset,
}

impl PetAction {
    fn emit(&self, app: &AppHandle) {
        let _ = app.emit_to(EventTarget::window("main"), "pet-input", self);
    }
}
