use crate::dev_server::{stop_for_window, DevServerManager};
use serde::Serialize;
use std::{
    collections::HashMap,
    fs,
    io::Read,
    path::{Component, Path, PathBuf},
    sync::Mutex,
};
use tauri::{Manager, State, WebviewWindow};
use tauri_plugin_dialog::DialogExt;

const MAX_FILE_BYTES: u64 = 1024 * 1024;
const MAX_LIST_ENTRIES: usize = 2500;
const MAX_VISITED_ENTRIES: usize = 20_000;
const MAX_DEPTH: usize = 12;
const ALLOWED_EXTENSIONS: &[&str] = &[
    "css", "html", "js", "jsx", "json", "mjs", "mts", "scss", "ts", "tsx", "vue",
];
const IGNORED_DIRECTORIES: &[&str] = &[
    ".git",
    ".next",
    ".nuxt",
    ".output",
    "build",
    "coverage",
    "dist",
    "node_modules",
];

#[derive(Default)]
pub struct AuthorizedProjectRoots(Mutex<HashMap<String, PathBuf>>);

#[derive(Default)]
pub struct ProjectSourceWriteLock(Mutex<()>);

#[cfg(feature = "native-test")]
static NEXT_TEST_PROJECT_SOURCE_PICK: Mutex<Option<PathBuf>> = Mutex::new(None);

pub fn forget_project_source_window(window_label: &str, roots: &AuthorizedProjectRoots) {
    if let Ok(mut roots) = roots.0.lock() {
        roots.remove(window_label);
    }
}

#[cfg(feature = "native-test")]
#[tauri::command]
pub fn native_test_set_next_project_source_pick(root: String) -> Result<(), String> {
    let selected = PathBuf::from(root);
    let metadata = fs::symlink_metadata(&selected).map_err(|error| error.to_string())?;
    if metadata.file_type().is_symlink() || !metadata.is_dir() {
        return Err("Native test root must be a regular directory".to_owned());
    }
    let canonical = selected.canonicalize().map_err(|error| error.to_string())?;
    *NEXT_TEST_PROJECT_SOURCE_PICK
        .lock()
        .map_err(|_| "Project access state is unavailable".to_owned())? = Some(canonical);
    Ok(())
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectSourceEntry {
    path: String,
    name: String,
    size: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectSourceListing {
    files: Vec<ProjectSourceEntry>,
    truncated: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectSourceContent {
    path: String,
    content: String,
    revision: String,
}

pub fn authorized_project_root(
    window_label: &str,
    roots: &AuthorizedProjectRoots,
) -> Result<PathBuf, String> {
    let roots = roots
        .0
        .lock()
        .map_err(|_| "Project access state is unavailable".to_owned())?;
    let root = roots
        .get(window_label)
        .ok_or_else(|| "Attach a project folder first".to_owned())?;
    let canonical = root
        .canonicalize()
        .map_err(|_| "The attached project folder is no longer available".to_owned())?;
    if canonical != *root || !canonical.is_dir() {
        return Err("The attached project folder changed; attach it again".to_owned());
    }
    Ok(canonical)
}

#[tauri::command]
pub async fn choose_project_source_root(
    window: WebviewWindow,
    roots: State<'_, AuthorizedProjectRoots>,
    servers: State<'_, DevServerManager>,
) -> Result<Option<String>, String> {
    let label = window.label().to_owned();
    let app = window.app_handle().clone();
    #[cfg(feature = "native-test")]
    let test_selected = NEXT_TEST_PROJECT_SOURCE_PICK
        .lock()
        .map_err(|_| "Project access state is unavailable".to_owned())?
        .take();
    #[cfg(not(feature = "native-test"))]
    let test_selected: Option<PathBuf> = None;
    let selected = if let Some(selected) = test_selected {
        Some(selected)
    } else {
        let selected = tauri::async_runtime::spawn_blocking(move || {
            app.dialog().file().blocking_pick_folder()
        })
        .await
        .map_err(|error| error.to_string())?;
        selected
            .map(|selected| selected.into_path().map_err(|error| error.to_string()))
            .transpose()?
    };
    let Some(selected) = selected else {
        return Ok(None);
    };
    let metadata = fs::symlink_metadata(&selected).map_err(|error| error.to_string())?;
    if metadata.file_type().is_symlink() || !metadata.is_dir() {
        return Err("Choose a regular project folder".to_owned());
    }
    let canonical = selected.canonicalize().map_err(|error| error.to_string())?;
    if authorized_project_root(&label, &roots).ok().as_ref() != Some(&canonical) {
        stop_for_window(&label, &servers);
    }
    roots
        .0
        .lock()
        .map_err(|_| "Project access state is unavailable".to_owned())?
        .insert(label, canonical.clone());
    Ok(Some(canonical.to_string_lossy().into_owned()))
}

#[tauri::command]
pub fn attached_project_source_root(
    window: WebviewWindow,
    roots: State<'_, AuthorizedProjectRoots>,
) -> Result<Option<String>, String> {
    let Ok(root) = authorized_project_root(window.label(), &roots) else {
        return Ok(None);
    };
    Ok(Some(root.to_string_lossy().into_owned()))
}

#[tauri::command]
pub fn detach_project_source_root(
    window: WebviewWindow,
    roots: State<'_, AuthorizedProjectRoots>,
    servers: State<'_, DevServerManager>,
) -> Result<(), String> {
    stop_for_window(window.label(), &servers);
    roots
        .0
        .lock()
        .map_err(|_| "Project access state is unavailable".to_owned())?
        .remove(window.label());
    Ok(())
}

#[tauri::command]
pub fn list_project_source_files(
    window: WebviewWindow,
    roots: State<'_, AuthorizedProjectRoots>,
) -> Result<ProjectSourceListing, String> {
    let root = authorized_project_root(window.label(), &roots)?;
    let mut entries = Vec::new();
    let mut visited = 0;
    let truncated = collect_source_files(
        &root,
        &root,
        0,
        &mut entries,
        &mut visited,
        MAX_VISITED_ENTRIES,
    )?;
    entries.sort_by(|left, right| left.path.cmp(&right.path));
    Ok(ProjectSourceListing {
        files: entries,
        truncated,
    })
}

#[tauri::command]
pub fn read_project_source_file(
    window: WebviewWindow,
    roots: State<'_, AuthorizedProjectRoots>,
    relative_path: String,
) -> Result<ProjectSourceContent, String> {
    let root = authorized_project_root(window.label(), &roots)?;
    read_project_file_at(&root, &relative_path)
}

#[tauri::command]
pub fn save_project_source_file(
    window: WebviewWindow,
    roots: State<'_, AuthorizedProjectRoots>,
    write_lock: State<'_, ProjectSourceWriteLock>,
    relative_path: String,
    content: String,
    expected_revision: String,
) -> Result<ProjectSourceContent, String> {
    let root = authorized_project_root(window.label(), &roots)?;
    let _write_guard = write_lock
        .0
        .lock()
        .map_err(|_| "Project write access is unavailable".to_owned())?;
    save_project_file(&root, &relative_path, &content, &expected_revision)
}

fn save_project_file(
    root: &Path,
    relative_path: &str,
    content: &str,
    expected_revision: &str,
) -> Result<ProjectSourceContent, String> {
    if content.len() as u64 > MAX_FILE_BYTES || content.contains('\0') {
        return Err("The edited file exceeds the text file limit".to_owned());
    }
    let path = resolve_project_file(root, relative_path)?;
    let before = read_bounded_file(&path)?;
    if revision(&before) != expected_revision {
        return Err("The file changed on disk; reload it before saving".to_owned());
    }
    let metadata = fs::symlink_metadata(&path).map_err(|error| error.to_string())?;
    let permissions = metadata.permissions();
    let parent = path
        .parent()
        .ok_or_else(|| "The source file has no parent folder".to_owned())?;
    let mut temporary =
        tempfile::NamedTempFile::new_in(parent).map_err(|error| error.to_string())?;
    std::io::Write::write_all(&mut temporary, content.as_bytes())
        .map_err(|error| error.to_string())?;
    fs::set_permissions(temporary.path(), permissions).map_err(|error| error.to_string())?;
    temporary
        .as_file()
        .sync_all()
        .map_err(|error| error.to_string())?;

    let current_path = resolve_project_file(root, relative_path)?;
    let current_bytes = read_bounded_file(&current_path)?;
    if revision(&current_bytes) != expected_revision {
        return Err("The file changed on disk; reload it before saving".to_owned());
    }
    temporary
        .persist(&current_path)
        .map_err(|error| error.error.to_string())?;

    let saved = content.as_bytes().to_vec();
    Ok(ProjectSourceContent {
        path: relative_path.to_owned(),
        revision: revision(&saved),
        content: String::from_utf8(saved).map_err(|_| "Invalid UTF-8 content".to_owned())?,
    })
}

fn collect_source_files(
    root: &Path,
    directory: &Path,
    depth: usize,
    entries: &mut Vec<ProjectSourceEntry>,
    visited: &mut usize,
    visit_limit: usize,
) -> Result<bool, String> {
    if depth > MAX_DEPTH || entries.len() >= MAX_LIST_ENTRIES {
        return Ok(true);
    }
    let children = fs::read_dir(directory).map_err(|error| error.to_string())?;
    for child in children {
        *visited += 1;
        if *visited > visit_limit || entries.len() >= MAX_LIST_ENTRIES {
            return Ok(true);
        }
        let child = child.map_err(|error| error.to_string())?;
        let path = child.path();
        let metadata = match fs::symlink_metadata(&path) {
            Ok(metadata) => metadata,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => continue,
            Err(error) => return Err(error.to_string()),
        };
        if metadata.file_type().is_symlink() {
            continue;
        }
        if metadata.is_dir() {
            let name = child.file_name();
            if name
                .to_str()
                .is_some_and(|name| IGNORED_DIRECTORIES.contains(&name))
            {
                continue;
            }
            if collect_source_files(root, &path, depth + 1, entries, visited, visit_limit)? {
                return Ok(true);
            }
            continue;
        }
        if !metadata.is_file()
            || metadata.len() > MAX_FILE_BYTES
            || !is_allowed_text_extension(&path)
        {
            continue;
        }
        let Ok(relative) = path.strip_prefix(root) else {
            continue;
        };
        let Some(relative_path) = relative.to_str().map(|value| value.replace('\\', "/")) else {
            continue;
        };
        let Some(name) = path.file_name().and_then(|name| name.to_str()) else {
            continue;
        };
        entries.push(ProjectSourceEntry {
            path: relative_path,
            name: name.to_owned(),
            size: metadata.len(),
        });
    }
    Ok(false)
}

fn resolve_project_file(root: &Path, relative_path: &str) -> Result<PathBuf, String> {
    let relative = Path::new(relative_path);
    if relative.as_os_str().is_empty()
        || relative
            .components()
            .any(|component| !matches!(component, Component::Normal(_)))
    {
        return Err("Choose a relative source file inside the attached project".to_owned());
    }
    let mut candidate = root.to_path_buf();
    for component in relative.components() {
        let Component::Normal(part) = component else {
            return Err("Invalid source file path".to_owned());
        };
        candidate.push(part);
        let metadata = fs::symlink_metadata(&candidate).map_err(|error| error.to_string())?;
        if metadata.file_type().is_symlink() {
            return Err("Symbolic links are not available in the source editor".to_owned());
        }
    }
    let metadata = fs::symlink_metadata(&candidate).map_err(|error| error.to_string())?;
    if !metadata.is_file()
        || metadata.len() > MAX_FILE_BYTES
        || !is_allowed_text_extension(&candidate)
    {
        return Err("Only supported text source files can be opened".to_owned());
    }
    let canonical = candidate
        .canonicalize()
        .map_err(|error| error.to_string())?;
    if !canonical.starts_with(root) {
        return Err("The source file is outside the attached project".to_owned());
    }
    Ok(canonical)
}

fn read_bounded_file(path: &Path) -> Result<Vec<u8>, String> {
    let metadata = fs::symlink_metadata(path).map_err(|error| error.to_string())?;
    if metadata.file_type().is_symlink() || !metadata.is_file() || metadata.len() > MAX_FILE_BYTES {
        return Err("The source file changed type or exceeds the size limit".to_owned());
    }
    let file = fs::File::open(path).map_err(|error| error.to_string())?;
    let mut bytes = Vec::with_capacity(metadata.len() as usize);
    file.take(MAX_FILE_BYTES + 1)
        .read_to_end(&mut bytes)
        .map_err(|error| error.to_string())?;
    if bytes.len() as u64 > MAX_FILE_BYTES {
        return Err("The source file exceeds the size limit".to_owned());
    }
    Ok(bytes)
}

fn is_allowed_text_extension(path: &Path) -> bool {
    path.extension()
        .and_then(|extension| extension.to_str())
        .is_some_and(|extension| {
            ALLOWED_EXTENSIONS.contains(&extension.to_ascii_lowercase().as_str())
        })
}

fn revision(bytes: &[u8]) -> String {
    use sha2::{Digest, Sha256};
    let digest = Sha256::digest(bytes);
    digest.iter().map(|byte| format!("{byte:02x}")).collect()
}

#[cfg(test)]
mod tests {
    use super::{
        collect_source_files, is_allowed_text_extension, read_project_file_at,
        resolve_project_file, revision, save_project_file, ProjectSourceEntry,
    };
    use std::{fs, path::Path};

    #[test]
    fn rejects_absolute_parent_and_current_directory_paths() {
        let root = Path::new("/tmp/project");
        for path in ["../secret.ts", "./src/App.ts", "/tmp/project/src/App.ts"] {
            assert!(resolve_project_file(root, path).is_err());
        }
    }

    #[test]
    fn accepts_only_known_text_extensions() {
        assert!(is_allowed_text_extension(Path::new("src/App.vue")));
        assert!(is_allowed_text_extension(Path::new("package.json")));
        assert!(!is_allowed_text_extension(Path::new("image.png")));
    }

    #[test]
    fn bounds_traversal_even_when_entries_are_not_supported_source_files() {
        let temporary = tempfile::tempdir().unwrap();
        for index in 0..8 {
            fs::write(
                temporary.path().join(format!("ignored-{index}.png")),
                "image",
            )
            .unwrap();
        }
        let mut entries = Vec::<ProjectSourceEntry>::new();
        let mut visited = 0;
        let truncated = collect_source_files(
            temporary.path(),
            temporary.path(),
            0,
            &mut entries,
            &mut visited,
            3,
        )
        .unwrap();
        assert!(truncated);
        assert!(visited <= 4);
        assert!(entries.is_empty());
    }

    #[test]
    fn refuses_to_overwrite_a_file_changed_since_it_was_opened() {
        let temporary = tempfile::tempdir().unwrap();
        let root = temporary.path().canonicalize().unwrap();
        fs::create_dir_all(root.join("src")).unwrap();
        let path = root.join("src/App.ts");
        fs::write(&path, "const x = 1;\n").unwrap();
        let opened = read_project_file_at(&root, "src/App.ts").unwrap();
        fs::write(&path, "const y = 1;\n").unwrap();

        let error =
            save_project_file(&root, "src/App.ts", "const z = 1;\n", &opened.revision).unwrap_err();
        assert!(error.contains("changed on disk"));
        assert_eq!(fs::read_to_string(path).unwrap(), "const y = 1;\n");
    }

    #[test]
    fn saves_utf8_content_and_returns_a_new_revision() {
        let temporary = tempfile::tempdir().unwrap();
        let root = temporary.path().canonicalize().unwrap();
        fs::create_dir_all(root.join("src")).unwrap();
        let path = root.join("src/App.ts");
        fs::write(&path, "const x = 1;\n").unwrap();
        let first = read_project_file_at(&root, "src/App.ts").unwrap();
        let saved =
            save_project_file(&root, "src/App.ts", "const x = 2;\n", &first.revision).unwrap();
        assert_eq!(saved.content, "const x = 2;\n");
        assert_ne!(saved.revision, first.revision);
        assert_eq!(revision(b"const x = 2;\n"), saved.revision);
        assert_eq!(fs::read_to_string(path).unwrap(), saved.content);
    }

    #[cfg(unix)]
    #[test]
    fn refuses_a_symlink_inside_the_project() {
        let root =
            std::env::temp_dir().join(format!("open-pencil-source-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(root.join("src")).unwrap();
        let outside = root.with_extension("outside.ts");
        fs::write(&outside, "outside").unwrap();
        std::os::unix::fs::symlink(&outside, root.join("src/App.ts")).unwrap();
        let canonical_root = root.canonicalize().unwrap();
        assert!(resolve_project_file(&canonical_root, "src/App.ts").is_err());
        fs::remove_file(root.join("src/App.ts")).unwrap();
        fs::remove_file(outside).unwrap();
        fs::remove_dir_all(root).unwrap();
    }
}

fn read_project_file_at(root: &Path, relative_path: &str) -> Result<ProjectSourceContent, String> {
    let path = resolve_project_file(root, relative_path)?;
    let bytes = read_bounded_file(&path)?;
    let content = String::from_utf8(bytes.clone())
        .map_err(|_| "This file is not valid UTF-8 text".to_owned())?;
    if content.contains('\0') {
        return Err("Binary files cannot be opened in the source editor".to_owned());
    }
    Ok(ProjectSourceContent {
        path: relative_path.to_owned(),
        content,
        revision: revision(&bytes),
    })
}
