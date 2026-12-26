mod credentials;
mod dev_server;
mod fig_container;
mod fonts;
mod http;
mod menu;
mod menu_events;
mod project_sources;
#[cfg(target_os = "macos")]
mod window;

use credentials::{
    credential_access_paused, credential_read, credential_remove, credential_retry_access,
    credential_status, credential_store_availability, credential_write,
};
#[cfg(feature = "native-test")]
use dev_server::native_test_confirm_next_project_dev_server_start;
use dev_server::{
    list_project_dev_server_options, project_dev_server_status, start_project_dev_server,
    stop_for_window, stop_project_dev_server, DevServerManager,
};
use fig_container::build_fig_file;
use fonts::{list_system_fonts, load_system_font};
use http::proxy_http_request;
use menu::{install_app_menu, native_menu_checked, set_native_menu_checked};
use menu_events::handle_menu_event;
#[cfg(feature = "native-test")]
use project_sources::native_test_set_next_project_source_pick;
use project_sources::{
    attached_project_source_root, choose_project_source_root, detach_project_source_root,
    forget_project_source_window, list_project_source_files, read_project_source_file,
    save_project_source_file, AuthorizedProjectRoots, ProjectSourceWriteLock,
};
use std::{
    path::{Path, PathBuf},
    sync::Mutex,
};
use tauri::{Emitter, Manager};
#[cfg(feature = "native-test")]
use tauri::{State, WebviewWindow};
use tauri_plugin_fs::FsExt;
#[cfg(target_os = "macos")]
use window::show_main_window;

#[derive(Clone, serde::Serialize)]
struct PendingOpenFile {
    path: String,
}

struct PendingOpen(Mutex<Vec<PendingOpenFile>>);

#[tauri::command]
fn take_pending_open(state: tauri::State<PendingOpen>) -> Vec<PendingOpenFile> {
    state
        .0
        .lock()
        .map(|mut pending| pending.drain(..).collect())
        .unwrap_or_default()
}

#[tauri::command]
fn set_recent_files(app: tauri::AppHandle, paths: Vec<String>) -> Result<(), String> {
    install_app_menu(&app, &paths).map_err(|error| error.to_string())
}

#[tauri::command]
fn mcp_executable_available() -> bool {
    which::which("openpencil-mcp-http").is_ok()
}

fn handle_window_destroyed(
    window_label: &str,
    roots: &AuthorizedProjectRoots,
    servers: &DevServerManager,
) {
    forget_project_source_window(window_label, roots);
    stop_for_window(window_label, servers);
}

#[cfg(feature = "native-test")]
#[tauri::command]
fn native_test_window_destroyed_cleanup(
    window: WebviewWindow,
    roots: State<'_, AuthorizedProjectRoots>,
    servers: State<'_, DevServerManager>,
) {
    handle_window_destroyed(window.label(), &roots, &servers);
}

fn file_association_path(path: PathBuf) -> Option<PathBuf> {
    let path = path.canonicalize().ok()?;
    if !path.is_file() {
        return None;
    }
    let ext = path.extension()?.to_string_lossy().to_lowercase();
    matches!(ext.as_str(), "fig" | "pen").then_some(path)
}

fn path_from_arg(arg: String, cwd: &Path) -> Option<PathBuf> {
    if arg.starts_with('-') {
        return None;
    }

    if let Ok(url) = tauri::Url::parse(&arg) {
        if let Ok(path) = url.to_file_path() {
            return Some(path);
        }
    }

    let path = PathBuf::from(arg);
    Some(if path.is_absolute() {
        path
    } else {
        cwd.join(path)
    })
}

fn open_paths_from_args(args: Vec<String>, cwd: &Path) -> Vec<PathBuf> {
    args.into_iter()
        .filter_map(|arg| path_from_arg(arg, cwd))
        .filter_map(file_association_path)
        .collect()
}

fn queue_open_paths<R: tauri::Runtime>(app: &tauri::AppHandle<R>, paths: Vec<PathBuf>) {
    let files = paths
        .into_iter()
        .filter_map(|path| {
            let _ = app.fs_scope().allow_file(&path);
            Some(PendingOpenFile {
                path: path.to_string_lossy().into_owned(),
            })
        })
        .collect::<Vec<_>>();

    if files.is_empty() {
        return;
    }

    if let Ok(mut pending) = app.state::<PendingOpen>().0.lock() {
        pending.extend(files);
    }

    let _ = app.emit("open-associated-files", ());
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.set_focus();
    }
}

fn startup_open_paths() -> Vec<PathBuf> {
    let cwd = std::env::current_dir().unwrap_or_else(|_| PathBuf::from("."));
    open_paths_from_args(std::env::args().skip(1).collect(), &cwd)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let _ = fix_path_env::fix();

    let mut builder = tauri::Builder::default();

    #[cfg(feature = "native-test")]
    {
        builder = builder.plugin(tauri_plugin_wdio::init());
        builder = builder.plugin(tauri_plugin_wdio_webdriver::init());
    }

    #[cfg(all(
        any(target_os = "macos", windows, target_os = "linux"),
        not(feature = "native-test")
    ))]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
            queue_open_paths(app, open_paths_from_args(args, Path::new(&cwd)));
        }));
    }

    let builder = builder
        .manage(PendingOpen(Mutex::new(Vec::new())))
        .manage(AuthorizedProjectRoots::default())
        .manage(ProjectSourceWriteLock::default())
        .manage(DevServerManager::default())
        .invoke_handler(tauri::generate_handler![
            build_fig_file,
            credential_read,
            credential_access_paused,
            credential_retry_access,
            credential_remove,
            credential_status,
            credential_store_availability,
            credential_write,
            mcp_executable_available,
            list_system_fonts,
            load_system_font,
            proxy_http_request,
            set_recent_files,
            native_menu_checked,
            set_native_menu_checked,
            take_pending_open,
            choose_project_source_root,
            attached_project_source_root,
            detach_project_source_root,
            list_project_source_files,
            read_project_source_file,
            save_project_source_file,
            list_project_dev_server_options,
            start_project_dev_server,
            stop_project_dev_server,
            project_dev_server_status,
            #[cfg(feature = "native-test")]
            native_test_set_next_project_source_pick,
            #[cfg(feature = "native-test")]
            native_test_confirm_next_project_dev_server_start,
            #[cfg(feature = "native-test")]
            native_test_window_destroyed_cleanup
        ])
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_process::init());

    #[cfg(not(feature = "native-test"))]
    let builder = builder.plugin(tauri_plugin_updater::Builder::new().build());

    builder
        .on_menu_event(|app, event| {
            handle_menu_event(app, event.id().0.as_str());
        })
        .on_window_event(|window, event| {
            if matches!(event, tauri::WindowEvent::Destroyed) {
                handle_window_destroyed(
                    window.label(),
                    &window.state::<AuthorizedProjectRoots>(),
                    &window.state::<DevServerManager>(),
                );
            }
        })
        .setup(|app| {
            queue_open_paths(app.handle(), startup_open_paths());
            Ok(install_app_menu(app.handle(), &[])?)
        })
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|_app, event| match event {
            #[cfg(target_os = "macos")]
            tauri::RunEvent::Opened { urls } => {
                let paths = urls
                    .into_iter()
                    .filter_map(|url| url.to_file_path().ok())
                    .filter_map(file_association_path)
                    .collect();
                queue_open_paths(_app, paths);
            }
            #[cfg(target_os = "macos")]
            tauri::RunEvent::Reopen {
                has_visible_windows,
                ..
            } => {
                if !has_visible_windows {
                    show_main_window(_app);
                }
            }
            _ => {}
        });
}
