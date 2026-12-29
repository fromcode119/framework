//! Deletes what a stopped guest left on disk. The guest chose how many files there are and how deep they lie, and the
//! spawner serves every site, so nothing is deleted here: the directory is moved aside, which takes no time and frees
//! its name, and a process of its own (`rm`, which neither recurses nor follows links) deletes it.

use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;

/// No guest id starts with a dot, so nothing else has such a name.
const ASIDE: &str = ".gone-";
/// Its last process may still be ending, and writing, when the first try begins.
const TRIES: u32 = 5;
const PAUSE: Duration = Duration::from_millis(200);

/// Takes the directories of the guest `id` away. One started later under the same id is given new ones.
pub fn remove(runtime_dir: &Path, id: &str) {
    static COUNT: AtomicU64 = AtomicU64::new(0);
    if id.is_empty() || id.starts_with('.') || !id.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.')) {
        return;
    }
    let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or_default();
    let aside = runtime_dir.join(format!("{ASIDE}{now}-{}", COUNT.fetch_add(1, Ordering::Relaxed)));
    match std::fs::rename(runtime_dir.join(id), &aside) {
        Ok(()) => delete(aside),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
        Err(error) => eprintln!("[spawner] {id}: its directory was not removed: {error}"),
    }
}

/// Deletes what an earlier spawner had moved aside and not finished.
pub fn sweep(runtime_dir: &Path) {
    for entry in std::fs::read_dir(runtime_dir).into_iter().flatten().flatten() {
        if entry.file_name().to_string_lossy().starts_with(ASIDE) {
            delete(entry.path());
        }
    }
}

fn delete(dir: PathBuf) {
    std::thread::spawn(move || {
        for _ in 0..TRIES {
            let _ = Command::new("/bin/rm").arg("-rf").arg("--").arg(&dir).env_clear().stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).status();
            if std::fs::symlink_metadata(&dir).is_err() {
                return;
            }
            std::thread::sleep(PAUSE);
        }
        eprintln!("[spawner] {} was not removed", dir.display());
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    fn emptied(dir: &Path) -> bool {
        (0..200).any(|_| {
            std::thread::sleep(Duration::from_millis(25));
            std::fs::read_dir(dir).unwrap().next().is_none()
        })
    }

    #[test]
    fn a_deep_tree_is_gone_from_its_name_at_once_and_from_the_disk_soon() {
        let runtime = tempfile::tempdir().unwrap();
        // Deeper than any path may be long: made as a guest makes it, one directory at a time.
        let made = Command::new("/bin/sh").arg("-c").arg("mkdir g.1 && cd g.1 && i=0; while [ $i -lt 3000 ]; do mkdir deeper && cd -P deeper || exit 1; i=$((i+1)); done").current_dir(runtime.path()).status();
        assert!(made.is_ok() && runtime.path().join("g.1/deeper").is_dir());
        remove(runtime.path(), "g.1");
        assert!(!runtime.path().join("g.1").exists());
        assert!(emptied(runtime.path()));
    }

    #[test]
    fn what_an_earlier_spawner_left_is_swept_and_a_guests_directory_is_not() {
        let runtime = tempfile::tempdir().unwrap();
        std::fs::create_dir(runtime.path().join(".gone-1-0")).unwrap();
        std::fs::create_dir(runtime.path().join("kept")).unwrap();
        sweep(runtime.path());
        remove(runtime.path(), "../kept");
        std::thread::sleep(Duration::from_millis(300));
        assert!(!runtime.path().join(".gone-1-0").exists());
        assert!(runtime.path().join("kept").exists());
    }
}
