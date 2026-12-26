use crate::project_sources::{authorized_project_root, AuthorizedProjectRoots};
use process_wrap::std::{ChildWrapper, CommandWrap};
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::{
    collections::{HashMap, VecDeque},
    fs,
    io::Read,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::{mpsc, Arc, Mutex},
    thread,
    time::{Duration, Instant},
};
use tauri::{Emitter, State, WebviewWindow};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};

#[cfg(feature = "native-test")]
static AUTO_CONFIRM_NEXT_START: std::sync::atomic::AtomicBool =
    std::sync::atomic::AtomicBool::new(false);

const MAX_PACKAGE_JSON_BYTES: u64 = 1024 * 1024;
const MAX_SCRIPT_CHARS: usize = 4000;
const MAX_SCRIPTS: usize = 200;
const MAX_LOG_BYTES: usize = 128 * 1024;
const MAX_PENDING_LOG_BYTES: usize = 16 * 1024;
#[cfg(unix)]
const STOP_GRACE: Duration = Duration::from_secs(2);
const MANAGERS: &[&str] = &["bun", "npm", "pnpm", "yarn"];

#[derive(Default, Clone)]
pub struct DevServerManager(Arc<Mutex<HashMap<String, DevServerSession>>>);

#[cfg(feature = "native-test")]
#[tauri::command]
pub fn native_test_confirm_next_project_dev_server_start() {
    AUTO_CONFIRM_NEXT_START.store(true, std::sync::atomic::Ordering::SeqCst);
}

struct DevServerSession {
    id: String,
    root: PathBuf,
    manager: String,
    script: String,
    status: String,
    stop: mpsc::Sender<()>,
    logs: Arc<Mutex<LogBuffer>>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DevServerScript {
    name: String,
    command: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DevServerOptions {
    scripts: Vec<DevServerScript>,
    managers: Vec<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DevServerStatus {
    session_id: String,
    manager: String,
    script: String,
    root: String,
    status: String,
    logs: String,
    truncated_bytes: u64,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct DevServerOutput {
    session_id: String,
    chunks: Vec<LogChunk>,
    truncated_bytes: u64,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct LogChunk {
    stream: String,
    text: String,
}

#[derive(Default)]
struct LogBuffer {
    chunks: VecDeque<LogChunk>,
    pending: VecDeque<LogChunk>,
    bytes: usize,
    pending_bytes: usize,
    truncated_bytes: u64,
    pending_truncated_bytes: u64,
}

impl LogBuffer {
    fn append(&mut self, stream: &str, bytes: &[u8]) {
        let text = String::from_utf8_lossy(bytes).into_owned();
        if text.is_empty() {
            return;
        }
        let chunk = LogChunk {
            stream: stream.to_owned(),
            text,
        };
        let size = chunk.text.len();
        self.bytes += size;
        self.pending_bytes += size;
        self.chunks.push_back(chunk.clone());
        self.pending.push_back(chunk);
        while self.bytes > MAX_LOG_BYTES {
            if let Some(removed) = self.chunks.pop_front() {
                self.bytes -= removed.text.len();
                self.truncated_bytes += removed.text.len() as u64;
            } else {
                break;
            }
        }
        while self.pending_bytes > MAX_PENDING_LOG_BYTES {
            if let Some(removed) = self.pending.pop_front() {
                self.pending_bytes -= removed.text.len();
                self.pending_truncated_bytes += removed.text.len() as u64;
            } else {
                break;
            }
        }
    }

    fn snapshot(&self) -> (String, u64) {
        let logs = self
            .chunks
            .iter()
            .map(|chunk| format!("[{}] {}", chunk.stream, chunk.text))
            .collect::<String>();
        (logs, self.truncated_bytes)
    }

    fn take_pending(&mut self) -> (Vec<LogChunk>, u64) {
        self.pending_bytes = 0;
        let truncated_bytes = std::mem::take(&mut self.pending_truncated_bytes);
        (self.pending.drain(..).collect(), truncated_bytes)
    }
}

#[derive(Debug, PartialEq, Eq)]
struct PackageScript {
    name: String,
    command: String,
}

struct PackageSnapshot {
    scripts: Vec<DevServerScript>,
    all_scripts: Vec<DevServerScript>,
    revision: String,
}

#[tauri::command]
pub fn list_project_dev_server_options(
    window: WebviewWindow,
    roots: State<'_, AuthorizedProjectRoots>,
) -> Result<DevServerOptions, String> {
    let root = authorized_project_root(window.label(), &roots)?;
    let scripts = read_package_snapshot(&root)?.scripts;
    let managers = available_managers();
    Ok(DevServerOptions { scripts, managers })
}

#[tauri::command]
pub async fn start_project_dev_server(
    window: WebviewWindow,
    roots: State<'_, AuthorizedProjectRoots>,
    servers: State<'_, DevServerManager>,
    manager: String,
    script: String,
) -> Result<String, String> {
    let root = authorized_project_root(window.label(), &roots)?;
    let snapshot = read_package_snapshot(&root)?;
    let selected = selected_script(&snapshot, &script)?;
    let lifecycle_scripts = lifecycle_scripts(&snapshot, &script)?;
    let package_fingerprint = snapshot.revision;
    if selected.command.chars().count() > MAX_SCRIPT_CHARS {
        return Err("Le script est trop long pour être confirmé en entier".to_owned());
    }
    let executable = manager_executable(&manager)?;
    if servers
        .0
        .lock()
        .map_err(|_| "L’état du serveur est indisponible".to_owned())?
        .contains_key(window.label())
    {
        return Err("Arrêtez le serveur actuel avant d’en démarrer un autre".to_owned());
    }

    let display = format!("{} run {}", manager, selected.name);
    let root_display = root.display().to_string();
    let lifecycle_display = lifecycle_scripts
        .iter()
        .map(|candidate| format!("{}: {}", candidate.name, candidate.command))
        .collect::<Vec<_>>();
    let lifecycle_display = if lifecycle_display.is_empty() {
        "Aucun hook pre/post détecté.".to_owned()
    } else {
        format!(
            "Hooks que le gestionnaire peut aussi exécuter:\n{}",
            lifecycle_display.join("\n")
        )
    };
    let message = format!(
        "Projet : {root_display}\n\nCommande : {display}\nScript : {}\n{lifecycle_display}\n\nCe script s’exécute avec les permissions de votre compte. Il peut lire et modifier les fichiers accessibles, accéder au réseau et lancer des processus. Le dossier de travail n’est pas une sandbox. Seules les variables d’environnement de base sont transmises; les tokens et secrets de la session OpenPencil ne le sont pas.\n\nDémarrer ce script ?",
        selected.command,
    );
    #[cfg(feature = "native-test")]
    let confirmed = if AUTO_CONFIRM_NEXT_START.swap(false, std::sync::atomic::Ordering::SeqCst) {
        true
    } else {
        confirm_project_script_start(window.clone(), message).await?
    };
    #[cfg(not(feature = "native-test"))]
    let confirmed = confirm_project_script_start(window.clone(), message).await?;
    if !confirmed {
        return Err("Démarrage annulé".to_owned());
    }

    let current_root = authorized_project_root(window.label(), &roots)?;
    let current_snapshot = read_package_snapshot(&current_root)?;
    let current_script = selected_script(&current_snapshot, &script)?;
    if current_root != root
        || current_script != selected
        || current_snapshot.revision != package_fingerprint
    {
        return Err(
            "Le projet ou le script a changé pendant la confirmation; vérifiez puis réessayez"
                .to_owned(),
        );
    }
    let current_executable = manager_executable(&manager)?;
    if current_executable != executable {
        return Err("Le gestionnaire de paquets a changé; réessayez".to_owned());
    }

    let mut sessions = servers
        .0
        .lock()
        .map_err(|_| "L’état du serveur est indisponible".to_owned())?;
    if sessions.contains_key(window.label()) {
        return Err(
            "Un serveur a démarré pendant la confirmation; arrêtez-le avant de réessayer"
                .to_owned(),
        );
    }
    let mut command = Command::new(&executable);
    command
        .args(["run", selected.name.as_str()])
        .current_dir(&root)
        .env_clear();
    apply_minimal_environment(&mut command);
    command.stdout(Stdio::piped()).stderr(Stdio::piped());
    let mut command = CommandWrap::from(command);
    #[cfg(unix)]
    command.wrap(process_wrap::std::ProcessGroup::leader());
    #[cfg(windows)]
    command.wrap(process_wrap::std::JobObject);
    let mut child = command
        .spawn()
        .map_err(|error| format!("Impossible de démarrer {manager}: {error}"))?;
    let id = format!("{}-{}", std::process::id(), child.id());
    let logs = Arc::new(Mutex::new(LogBuffer::default()));
    if let Some(pipe) = child.stdout().take() {
        spawn_log_reader(pipe, "stdout", logs.clone());
    }
    if let Some(pipe) = child.stderr().take() {
        spawn_log_reader(pipe, "stderr", logs.clone());
    }

    let (stop, stop_rx) = mpsc::channel();
    let session = DevServerSession {
        id: id.clone(),
        root: root.clone(),
        manager: manager.clone(),
        script: selected.name,
        status: "running".to_owned(),
        stop,
        logs: logs.clone(),
    };
    sessions.insert(window.label().to_owned(), session);
    spawn_supervisor(
        window,
        servers.inner().clone(),
        id.clone(),
        logs,
        stop_rx,
        child,
    );
    Ok(id)
}

async fn confirm_project_script_start(
    window: WebviewWindow,
    message: String,
) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || {
        window
            .dialog()
            .message(message)
            .title("Démarrer le serveur du projet")
            .kind(MessageDialogKind::Warning)
            .buttons(MessageDialogButtons::OkCancel)
            .parent(&window)
            .blocking_show()
    })
    .await
    .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn stop_project_dev_server(
    window: WebviewWindow,
    servers: State<'_, DevServerManager>,
    session_id: String,
) -> Result<(), String> {
    stop_session(window.label(), &servers, Some(&session_id))
}

#[tauri::command]
pub fn project_dev_server_status(
    window: WebviewWindow,
    servers: State<'_, DevServerManager>,
) -> Result<Option<DevServerStatus>, String> {
    let sessions = servers
        .0
        .lock()
        .map_err(|_| "L’état du serveur est indisponible".to_owned())?;
    let Some(session) = sessions.get(window.label()) else {
        return Ok(None);
    };
    let (logs, truncated_bytes) = session
        .logs
        .lock()
        .map_err(|_| "Les logs du serveur sont indisponibles".to_owned())?
        .snapshot();
    Ok(Some(DevServerStatus {
        session_id: session.id.clone(),
        manager: session.manager.clone(),
        script: session.script.clone(),
        root: session.root.display().to_string(),
        status: session.status.clone(),
        logs,
        truncated_bytes,
    }))
}

pub fn stop_for_window(window_label: &str, servers: &DevServerManager) {
    let _ = stop_session(window_label, servers, None);
}

fn stop_session(
    window_label: &str,
    servers: &DevServerManager,
    expected_id: Option<&str>,
) -> Result<(), String> {
    let sessions = servers
        .0
        .lock()
        .map_err(|_| "L’état du serveur est indisponible".to_owned())?;
    let Some(session) = sessions.get(window_label) else {
        return Ok(());
    };
    if expected_id.is_some_and(|expected| expected != session.id) {
        return Err("Cette session de serveur n’appartient pas à cette fenêtre".to_owned());
    }
    session
        .stop
        .send(())
        .map_err(|_| "Le serveur a déjà terminé".to_owned())
}

fn spawn_supervisor(
    window: WebviewWindow,
    servers: DevServerManager,
    id: String,
    logs: Arc<Mutex<LogBuffer>>,
    stop_rx: mpsc::Receiver<()>,
    mut child: Box<dyn ChildWrapper>,
) {
    thread::spawn(move || {
        let mut stop_deadline = None;
        let mut stopped = false;
        let status = loop {
            if stop_rx.recv_timeout(Duration::from_millis(100)).is_ok() && !stopped {
                stopped = true;
                #[cfg(unix)]
                {
                    let _ = child.signal(libc::SIGTERM);
                    stop_deadline = Some(Instant::now() + STOP_GRACE);
                }
                #[cfg(windows)]
                {
                    let _ = child.kill();
                    stop_deadline = Some(Instant::now());
                }
            }
            if stop_deadline.is_some_and(|deadline| Instant::now() >= deadline) {
                let _ = child.kill();
                stop_deadline = None;
            }
            if let Ok(Some(status)) = child.try_wait() {
                break status.to_string();
            }
            flush_pending_logs(&window, &id, &logs);
        };
        let _ = child.kill();
        flush_pending_logs(&window, &id, &logs);
        if let Ok(mut sessions) = servers.0.lock() {
            if sessions
                .get(window.label())
                .is_some_and(|session| session.id == id)
            {
                sessions.remove(window.label());
            }
        }
        let _ = window.emit(
            "project-dev-server-exit",
            serde_json::json!({ "sessionId": id, "status": status }),
        );
    });
}

fn flush_pending_logs(window: &WebviewWindow, id: &str, logs: &Arc<Mutex<LogBuffer>>) {
    let Ok(mut logs) = logs.lock() else { return };
    let (chunks, truncated_bytes) = logs.take_pending();
    if chunks.is_empty() && truncated_bytes == 0 {
        return;
    }
    let _ = window.emit(
        "project-dev-server-output",
        DevServerOutput {
            session_id: id.to_owned(),
            chunks,
            truncated_bytes,
        },
    );
}

fn spawn_log_reader<R: Read + Send + 'static>(
    mut pipe: R,
    stream: &'static str,
    logs: Arc<Mutex<LogBuffer>>,
) {
    thread::spawn(move || {
        let mut buffer = [0; 4096];
        loop {
            match pipe.read(&mut buffer) {
                Ok(0) | Err(_) => break,
                Ok(count) => {
                    if let Ok(mut logs) = logs.lock() {
                        logs.append(stream, &buffer[..count]);
                    }
                }
            }
        }
    });
}

fn read_package_snapshot(root: &Path) -> Result<PackageSnapshot, String> {
    let bytes = read_package_json(root)?;
    let value: serde_json::Value = serde_json::from_slice(&bytes)
        .map_err(|_| "package.json contient un JSON invalide".to_owned())?;
    let scripts = value
        .get("scripts")
        .and_then(serde_json::Value::as_object)
        .ok_or_else(|| "package.json ne contient pas de scripts".to_owned())?;
    let mut all_scripts = scripts
        .iter()
        .filter_map(|(name, command)| {
            let command = command.as_str()?;
            (!name.is_empty()).then(|| DevServerScript {
                name: name.clone(),
                command: command.to_owned(),
            })
        })
        .collect::<Vec<_>>();
    all_scripts.sort_by(|left, right| left.name.cmp(&right.name));
    let result = all_scripts
        .iter()
        .filter(|script| script.command.chars().count() <= MAX_SCRIPT_CHARS)
        .take(MAX_SCRIPTS)
        .cloned()
        .collect();
    let revision = Sha256::digest(&bytes)
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect();
    Ok(PackageSnapshot {
        scripts: result,
        all_scripts,
        revision,
    })
}

fn lifecycle_scripts(
    snapshot: &PackageSnapshot,
    script: &str,
) -> Result<Vec<DevServerScript>, String> {
    let lifecycle_scripts = snapshot
        .all_scripts
        .iter()
        .filter(|candidate| {
            candidate.name == format!("pre{script}") || candidate.name == format!("post{script}")
        })
        .collect::<Vec<_>>();
    if lifecycle_scripts
        .iter()
        .any(|candidate| candidate.command.chars().count() > MAX_SCRIPT_CHARS)
    {
        return Err("Un hook pre/post dépasse la longueur maximale de confirmation".to_owned());
    }
    Ok(lifecycle_scripts.into_iter().cloned().collect())
}

fn read_package_json(root: &Path) -> Result<Vec<u8>, String> {
    let path = root.join("package.json");
    let metadata =
        fs::symlink_metadata(&path).map_err(|_| "package.json est introuvable".to_owned())?;
    if metadata.file_type().is_symlink()
        || !metadata.is_file()
        || metadata.len() > MAX_PACKAGE_JSON_BYTES
    {
        return Err("package.json doit être un fichier régulier de moins de 1 Mio".to_owned());
    }
    let bytes = fs::read(&path).map_err(|error| error.to_string())?;
    if bytes.len() as u64 > MAX_PACKAGE_JSON_BYTES {
        return Err("package.json dépasse la limite de 1 Mio".to_owned());
    }
    Ok(bytes)
}

fn selected_script(snapshot: &PackageSnapshot, name: &str) -> Result<PackageScript, String> {
    if name.is_empty() || name.starts_with('-') || name.chars().count() > 128 {
        return Err("Nom de script invalide".to_owned());
    }
    snapshot
        .scripts
        .iter()
        .find(|script| script.name == name)
        .map(|script| PackageScript {
            name: script.name.clone(),
            command: script.command.clone(),
        })
        .ok_or_else(|| "Ce script n’existe pas dans package.json".to_owned())
}

fn available_managers() -> Vec<String> {
    MANAGERS
        .iter()
        .filter(|manager| manager_executable(manager).is_ok())
        .map(|manager| (*manager).to_owned())
        .collect()
}

fn manager_executable(manager: &str) -> Result<PathBuf, String> {
    if !MANAGERS.contains(&manager) {
        return Err("Gestionnaire de paquets non pris en charge".to_owned());
    }
    let path = which::which(manager).map_err(|_| format!("{manager} n’est pas disponible"))?;
    #[cfg(windows)]
    if !matches!(
        path.extension().and_then(|ext| ext.to_str()),
        Some("exe" | "com")
    ) {
        return Err(format!(
            "{manager} n’a pas de binaire directement exécutable sur Windows"
        ));
    }
    path.canonicalize()
        .map_err(|_| format!("{manager} n’est plus disponible"))
}

fn apply_minimal_environment(command: &mut Command) {
    #[cfg(unix)]
    const ALLOWED: &[&str] = &["PATH", "HOME", "TMPDIR", "LANG", "LC_ALL", "LC_CTYPE"];
    #[cfg(windows)]
    const ALLOWED: &[&str] = &[
        "PATH",
        "USERPROFILE",
        "HOMEDRIVE",
        "HOMEPATH",
        "TEMP",
        "TMP",
        "SYSTEMROOT",
        "WINDIR",
        "APPDATA",
        "LOCALAPPDATA",
        "PATHEXT",
    ];
    for (key, value) in std::env::vars_os() {
        if key
            .to_str()
            .is_some_and(|key| is_allowed_environment_key(key, ALLOWED))
        {
            command.env(key, value);
        }
    }
}

fn is_allowed_environment_key(key: &str, allowed: &[&str]) -> bool {
    #[cfg(windows)]
    {
        allowed.contains(&key.to_ascii_uppercase().as_str())
    }
    #[cfg(not(windows))]
    {
        allowed.contains(&key)
    }
}

#[cfg(test)]
mod tests {
    use super::{
        lifecycle_scripts, read_package_snapshot, selected_script, stop_for_window,
        DevServerManager, DevServerSession, LogBuffer, MAX_LOG_BYTES, MAX_PENDING_LOG_BYTES,
        MAX_SCRIPTS, MAX_SCRIPT_CHARS,
    };
    use std::{
        fs,
        path::{Path, PathBuf},
        sync::{mpsc, Arc, Mutex},
    };

    #[test]
    fn lists_only_actual_string_scripts_and_bounds_command_length() {
        let temporary = tempfile::tempdir().unwrap();
        fs::write(
            temporary.path().join("package.json"),
            r#"{"scripts":{"dev":"vite --host 127.0.0.1","predev":"check-env","postdev":"cleanup","empty":"","bad":3,"huge":""}}"#,
        )
        .unwrap();
        let snapshot = read_package_snapshot(temporary.path()).unwrap();
        let scripts = &snapshot.scripts;
        assert!(scripts.iter().any(|script| script.name == "dev"));
        assert!(scripts.iter().any(|script| script.name == "predev"));
        assert!(scripts.iter().any(|script| script.name == "postdev"));
        assert!(!scripts.iter().any(|script| script.name == "bad"));
        assert!(selected_script(&snapshot, "missing").is_err());
    }

    #[test]
    fn detects_lifecycle_hooks_after_the_visible_script_limit() {
        let temporary = tempfile::tempdir().unwrap();
        let mut scripts = serde_json::Map::new();
        for index in 0..(MAX_SCRIPTS - 1) {
            scripts.insert(format!("a{index:03}"), serde_json::json!("noop"));
        }
        scripts.insert("dev".to_owned(), serde_json::json!("vite"));
        scripts.insert("predev".to_owned(), serde_json::json!("check-env"));
        fs::write(
            temporary.path().join("package.json"),
            serde_json::to_vec(&serde_json::json!({ "scripts": scripts })).unwrap(),
        )
        .unwrap();

        let snapshot = read_package_snapshot(temporary.path()).unwrap();
        assert!(snapshot.scripts.iter().any(|script| script.name == "dev"));
        assert!(!snapshot
            .scripts
            .iter()
            .any(|script| script.name == "predev"));
        assert_eq!(
            lifecycle_scripts(&snapshot, "dev").unwrap()[0].name,
            "predev"
        );
    }

    #[test]
    fn refuses_to_confirm_a_lifecycle_hook_that_exceeds_the_display_limit() {
        let temporary = tempfile::tempdir().unwrap();
        fs::write(
            temporary.path().join("package.json"),
            serde_json::json!({
                "scripts": {
                    "dev": "vite",
                    "predev": "x".repeat(MAX_SCRIPT_CHARS + 1)
                }
            })
            .to_string(),
        )
        .unwrap();

        let snapshot = read_package_snapshot(temporary.path()).unwrap();
        assert!(lifecycle_scripts(&snapshot, "dev").is_err());
    }

    #[test]
    fn manager_script_names_are_data_not_shell_fragments() {
        let temporary = tempfile::tempdir().unwrap();
        fs::write(
            temporary.path().join("package.json"),
            r#"{"scripts":{"dev & touch /tmp/not-run":"vite"}}"#,
        )
        .unwrap();
        assert_eq!(
            selected_script(
                &read_package_snapshot(temporary.path()).unwrap(),
                "dev & touch /tmp/not-run"
            )
            .unwrap()
            .name,
            "dev & touch /tmp/not-run"
        );
        assert!(!Path::new("/tmp/not-run").exists());
    }

    #[test]
    fn log_buffers_remain_bounded_and_report_truncation() {
        let mut logs = LogBuffer::default();
        logs.append("stdout", &vec![b'x'; MAX_LOG_BYTES + 8192]);
        assert!(logs.bytes <= MAX_LOG_BYTES);
        assert!(logs.pending_bytes <= MAX_PENDING_LOG_BYTES);
        assert!(logs.truncated_bytes > 0);
        assert!(logs.pending_truncated_bytes > 0);
    }

    #[test]
    fn window_destruction_stops_only_that_windows_server_session() {
        let manager = DevServerManager::default();
        let (owner_stop, owner_receiver) = mpsc::channel();
        let (other_stop, other_receiver) = mpsc::channel();
        let logs = Arc::new(Mutex::new(LogBuffer::default()));
        {
            let mut sessions = manager.0.lock().unwrap();
            for (window, id, stop) in [
                ("owner", "owner-session", owner_stop),
                ("other", "other-session", other_stop),
            ] {
                sessions.insert(
                    window.to_owned(),
                    DevServerSession {
                        id: id.to_owned(),
                        root: PathBuf::new(),
                        manager: "bun".to_owned(),
                        script: "dev".to_owned(),
                        status: "running".to_owned(),
                        stop,
                        logs: logs.clone(),
                    },
                );
            }
        }

        stop_for_window("owner", &manager);

        assert!(owner_receiver.try_recv().is_ok());
        assert!(other_receiver.try_recv().is_err());
    }
}
