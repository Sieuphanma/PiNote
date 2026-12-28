// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde::Serialize;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::{Manager, State};
#[cfg(target_os = "macos")]
use tauri::Emitter;

struct PendingOpenFile(Mutex<Option<PathBuf>>);

#[derive(Serialize, Clone)]
struct OpenedFilePayload {
    name: String,
    ext: String,
    base64: String,
}

fn is_supported_ext(path: &Path) -> bool {
    match path.extension().and_then(|e| e.to_str()).map(|s| s.to_lowercase()) {
        Some(ext) if ext == "pdf" || ext == "docx" || ext == "pinote" => true,
        _ => false,
    }
}

fn encode_base64(input: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(((input.len() + 2) / 3) * 4);
    for chunk in input.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
        let triple = (b0 << 16) | (b1 << 8) | b2;

        out.push(TABLE[((triple >> 18) & 0x3F) as usize] as char);
        out.push(TABLE[((triple >> 12) & 0x3F) as usize] as char);
        if chunk.len() > 1 {
            out.push(TABLE[((triple >> 6) & 0x3F) as usize] as char);
        } else {
            out.push('=');
        }
        if chunk.len() > 2 {
            out.push(TABLE[(triple & 0x3F) as usize] as char);
        } else {
            out.push('=');
        }
    }
    out
}

fn read_file_payload(path: &Path) -> Option<OpenedFilePayload> {
    if !path.is_file() || !is_supported_ext(path) {
        return None;
    }
    let bytes = std::fs::read(path).ok()?;
    let name = path.file_name()?.to_string_lossy().to_string();
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_lowercase();
    Some(OpenedFilePayload {
        name,
        ext,
        base64: encode_base64(&bytes),
    })
}

#[tauri::command]
fn take_pending_open_file(state: State<PendingOpenFile>) -> Option<OpenedFilePayload> {
    let path = state.0.lock().ok()?.take()?;
    read_file_payload(&path)
}

fn main() {
    // Capture CLI file argument (Windows / Linux "Open with -> PiNote")
    let initial_file = std::env::args_os()
        .skip(1)
        .map(PathBuf::from)
        .find(|p| p.is_file() && is_supported_ext(p));

    let initial_title = initial_file
        .as_ref()
        .and_then(|p| p.file_name())
        .and_then(|n| n.to_str())
        .map(|name| format!("{} — PiNote", name));

    let app = tauri::Builder::default()
        .manage(PendingOpenFile(Mutex::new(initial_file)))
        .invoke_handler(tauri::generate_handler![take_pending_open_file])
        .build(tauri::generate_context!())
        .expect("error while building PiNote application");

    if let Some(title) = initial_title {
        if let Some(win) = app.get_webview_window("main") {
            let _ = win.set_title(&title);
        }
    }

    app.run(|app_handle, event| {
        // Handle macOS "Open With -> PiNote" (both on launch and while already running)
        #[cfg(target_os = "macos")]
        if let tauri::RunEvent::Opened { urls } = event {
            for url in urls {
                if let Ok(path) = url.to_file_path() {
                    if path.is_file() && is_supported_ext(&path) {
                        if let Some(state) = app_handle.try_state::<PendingOpenFile>() {
                            if let Ok(mut guard) = state.0.lock() {
                                *guard = Some(path.clone());
                            }
                        }
                        if let Some(name) = path.file_name().and_then(|n| n.to_str()) {
                            if let Some(win) = app_handle.get_webview_window("main") {
                                let _ = win.set_title(&format!("{} — PiNote", name));
                            }
                        }
                        if let Some(payload) = read_file_payload(&path) {
                            let _ = app_handle.emit("pinote-open-file", payload);
                        }
                        break;
                    }
                }
            }
        }
        #[cfg(not(target_os = "macos"))]
        let _ = (app_handle, event);
    });
}
