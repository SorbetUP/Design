use serde::{Deserialize, Serialize};
use std::{fs, path::PathBuf};
use tauri::{AppHandle, Manager};

const PROFILE_FILE: &str = "connection-profile.json";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ConnectionProfile {
    mode: String,
    server_url: String,
    account_email: Option<String>,
    remember_email: bool,
}

fn profile_path(app: &AppHandle) -> Result<PathBuf, String> {
    let directory = app
        .path()
        .app_config_dir()
        .map_err(|error| format!("Unable to resolve app config directory: {error}"))?;
    fs::create_dir_all(&directory).map_err(|error| format!("Unable to create config directory: {error}"))?;
    Ok(directory.join(PROFILE_FILE))
}

#[tauri::command]
fn load_connection_profile(app: AppHandle) -> Result<Option<ConnectionProfile>, String> {
    let path = profile_path(&app)?;
    if !path.exists() {
        return Ok(None);
    }

    let contents = fs::read_to_string(path).map_err(|error| format!("Unable to read connection profile: {error}"))?;
    serde_json::from_str(&contents)
        .map(Some)
        .map_err(|error| format!("Unable to parse connection profile: {error}"))
}

#[tauri::command]
fn save_connection_profile(app: AppHandle, profile: ConnectionProfile) -> Result<(), String> {
    if profile.server_url.trim().is_empty() {
        return Err("A server URL is required".to_string());
    }

    let path = profile_path(&app)?;
    let contents = serde_json::to_string_pretty(&profile)
        .map_err(|error| format!("Unable to serialize connection profile: {error}"))?;
    fs::write(path, contents).map_err(|error| format!("Unable to save connection profile: {error}"))
}

#[tauri::command]
fn clear_connection_profile(app: AppHandle) -> Result<(), String> {
    let path = profile_path(&app)?;
    if path.exists() {
        fs::remove_file(path).map_err(|error| format!("Unable to clear connection profile: {error}"))?;
    }
    Ok(())
}

#[tauri::command]
fn normalize_server_url(server_url: String) -> Result<String, String> {
    let trimmed = server_url.trim().trim_end_matches('/');
    let has_supported_scheme = trimmed.starts_with("http://") || trimmed.starts_with("https://");
    let has_whitespace = trimmed.chars().any(char::is_whitespace);

    if !has_supported_scheme || has_whitespace || trimmed.len() <= 8 {
        return Err("Use a valid HTTP or HTTPS server URL".to_string());
    }

    Ok(trimmed.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            load_connection_profile,
            save_connection_profile,
            clear_connection_profile,
            normalize_server_url
        ])
        .run(tauri::generate_context!())
        .expect("error while running Onlook desktop");
}

fn main() {
    run();
}
