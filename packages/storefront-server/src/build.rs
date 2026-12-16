//! The translation of a theme's program, as its own process (`template-renderer build`). What the translator parses is
//! gone when it exits, so the server never holds it. One translation runs at a time, each with the memory the container
//! has free now; a site that needs more is not translated (it renders in Node) and is not retried until there is room.

use std::collections::HashMap;
use std::fs;
use std::io::Read;
use std::path::Path;
use std::os::unix::process::CommandExt;
use std::process::{Command, Stdio};
use std::sync::Mutex;
use std::time::{Duration, Instant};

/// The most a translation is given: the largest site measured peaks at about 300 MiB held, 312 MiB resident.
pub const CEILING_MB: u64 = 384;
/// What is left for the rest of the container while a translation runs.
pub const RESERVE_MB: u64 = 24;
/// Below this a translation is not started: it could not finish.
pub const FLOOR_MB: u64 = 64;
/// The translator's exit code when it passed its memory limit and stopped itself.
pub const OUT_OF_MEMORY_EXIT: i32 = 3;
/// A translation that ran out of memory at one limit fails the same way at the same limit: it is offered this much more first.
pub const RETRY_MARGIN_MB: u64 = 32;

/// The limit to pass the translator, in MiB; None when too little is free to translate at all. Outside a container
/// with a memory limit nothing is known to be free, so the ceiling applies.
pub fn limit_mb(read: &dyn Fn(&str) -> Option<String>) -> Option<u64> {
    match free_mb(read) {
        None => Some(CEILING_MB),
        Some(free) => {
            let limit = (free - RESERVE_MB as f64).floor().min(CEILING_MB as f64);
            if limit >= FLOOR_MB as f64 { Some(limit as u64) } else { None }
        }
    }
}

/// The container's limit less what its processes hold (page cache the system gives back is not held).
pub fn free_mb(read: &dyn Fn(&str) -> Option<String>) -> Option<f64> {
    let number = |text: Option<String>| text.and_then(|t| { let t = t.trim().to_string(); if !t.is_empty() && t.bytes().all(|b| b.is_ascii_digit()) { t.parse::<f64>().ok() } else { None } });
    let stat = |text: Option<String>, key: &str| text.and_then(|t| t.lines().find(|l| l.starts_with(&format!("{key} "))).and_then(|l| l.split(' ').nth(1).and_then(|v| v.parse::<f64>().ok()))).unwrap_or(0.0);
    if let (Some(max), Some(used)) = (number(read("/sys/fs/cgroup/memory.max")), number(read("/sys/fs/cgroup/memory.current"))) {
        return Some((max - (used - stat(read("/sys/fs/cgroup/memory.stat"), "inactive_file")).max(0.0)) / 1048576.0);
    }
    if let (Some(max), Some(used)) = (number(read("/sys/fs/cgroup/memory/memory.limit_in_bytes")), number(read("/sys/fs/cgroup/memory/memory.usage_in_bytes"))) {
        if max < 2f64.powi(52) {
            return Some((max - (used - stat(read("/sys/fs/cgroup/memory/memory.stat"), "total_inactive_file")).max(0.0)) / 1048576.0);
        }
    }
    None
}

pub fn read_file(path: &str) -> Option<String> {
    fs::read_to_string(path).ok()
}

/// Why a translation did not produce a program.
#[derive(Debug, PartialEq)]
pub enum Outcome {
    Translated { problems_output: String },
    TooLittleMemory,
    OutOfMemoryBefore(u64),
    Failed { code: Option<i32>, last_output: String },
}

pub struct Translator {
    binary: String,
    timeout: Duration,
    /// One translation at a time.
    gate: Mutex<()>,
    /// By signature: the limit a translation ran out of memory at.
    out_of_memory_at: Mutex<HashMap<String, u64>>,
}

impl Translator {
    pub fn new(binary: &str, timeout: Duration) -> Translator {
        Translator { binary: binary.into(), timeout, gate: Mutex::new(()), out_of_memory_at: Mutex::new(HashMap::new()) }
    }

    /// `work` holds `build.json`; on success it holds `program.json`.
    pub fn translate(&self, signature: &str, work: &Path, read: &dyn Fn(&str) -> Option<String>) -> Outcome {
        let _one_at_a_time = self.gate.lock().unwrap();
        let Some(limit) = limit_mb(read) else { return Outcome::TooLittleMemory };
        if let Some(&failed_at) = self.out_of_memory_at.lock().unwrap().get(signature) {
            if limit < failed_at + RETRY_MARGIN_MB {
                return Outcome::OutOfMemoryBefore(failed_at);
            }
        }
        let (code, printed, output) = self.run(work, limit);
        let translated = code == Some(0) && work.join("program.json").exists();
        if translated {
            self.out_of_memory_at.lock().unwrap().remove(signature);
            // The problem list is what the translator printed; what it said on stderr is not part of it.
            return Outcome::Translated { problems_output: printed };
        }
        if code == Some(OUT_OF_MEMORY_EXIT) {
            self.out_of_memory_at.lock().unwrap().insert(signature.to_string(), limit);
        }
        let last_output = output.lines().rev().find(|l| !l.trim().is_empty()).unwrap_or("").to_string();
        Outcome::Failed { code, last_output }
    }

    /// The exit code (None: not started, or killed), what it printed, and that followed by what it said on stderr.
    fn run(&self, work: &Path, limit_mb: u64) -> (Option<i32>, String, String) {
        let mut command = Command::new(&self.binary);
        command
            .args(["build", work.join("build.json").to_str().unwrap_or(""), "--allow-problems", "--max-memory", &limit_mb.to_string()])
            .current_dir(work)
            // Its own process group: a timeout stops everything it started, not only the program the shell ran.
            .process_group(0)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        // Waited for here, so the orphan reaper must not take its exit status first.
        #[cfg(target_os = "linux")]
        let spawned = crate::reaper::spawn_waited(&mut command);
        #[cfg(not(target_os = "linux"))]
        let spawned = command.spawn().map(|child| (child, ()));
        let (mut child, _ours) = match spawned {
            Ok(spawned) => spawned,
            Err(error) => return (None, String::new(), error.to_string()),
        };
        // Both streams are drained while it runs, or a chatty translator would block on a full pipe.
        let mut out = child.stdout.take().unwrap();
        let mut err = child.stderr.take().unwrap();
        let out_reader = std::thread::spawn(move || { let mut s = String::new(); let _ = out.read_to_string(&mut s); s });
        let err_reader = std::thread::spawn(move || { let mut s = String::new(); let _ = err.read_to_string(&mut s); s });
        let started = Instant::now();
        let code = loop {
            match child.try_wait() {
                Ok(Some(status)) => break status.code(),
                Ok(None) if started.elapsed() > self.timeout => {
                    unsafe { libc::kill(-(child.id() as i32), libc::SIGKILL) };
                    let _ = child.wait();
                    break None;
                }
                Ok(None) => std::thread::sleep(Duration::from_millis(20)),
                Err(_) => break None,
            }
        };
        let printed = out_reader.join().unwrap_or_default();
        let text = format!("{printed}{}", err_reader.join().unwrap_or_default());
        (code, printed, text)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::os::unix::fs::PermissionsExt;

    fn files<'a>(entries: &'a [(&'a str, &'a str)]) -> impl Fn(&str) -> Option<String> + 'a {
        move |path| entries.iter().find(|(p, _)| *p == path).map(|(_, v)| v.to_string())
    }

    #[test]
    fn the_limit_is_what_is_free_less_the_reserve_never_above_the_ceiling_and_none_below_the_floor() {
        const MB: u64 = 1048576;
        let cgroup = |max: u64, used: u64| vec![("/sys/fs/cgroup/memory.max", Box::leak(max.to_string().into_boxed_str()) as &str), ("/sys/fs/cgroup/memory.current", Box::leak(used.to_string().into_boxed_str()) as &str)];
        let roomy = cgroup(2048 * MB, 100 * MB);
        assert_eq!(limit_mb(&files(&roomy)), Some(CEILING_MB));
        let tight = cgroup(300 * MB, 100 * MB);
        assert_eq!(limit_mb(&files(&tight)), Some(176));
        let starved = cgroup(100 * MB, 50 * MB);
        assert_eq!(limit_mb(&files(&starved)), None);
        assert_eq!(limit_mb(&files(&[])), Some(CEILING_MB), "no container limit known: the ceiling applies");
        let cache = vec![("/sys/fs/cgroup/memory.max", "419430400"), ("/sys/fs/cgroup/memory.current", "209715200"), ("/sys/fs/cgroup/memory.stat", "inactive_file 104857600\n")];
        assert_eq!(limit_mb(&files(&cache)), Some(276), "page cache the system gives back is not held");
    }

    fn translator(script: &str) -> (tempfile::TempDir, Translator, std::path::PathBuf) {
        let dir = tempfile::tempdir().unwrap();
        let binary = dir.path().join("template-renderer");
        fs::write(&binary, format!("#!/bin/sh\n{script}\n")).unwrap();
        fs::set_permissions(&binary, fs::Permissions::from_mode(0o755)).unwrap();
        let work = dir.path().join("work");
        fs::create_dir(&work).unwrap();
        fs::write(work.join("build.json"), "{}").unwrap();
        (dir, Translator::new(binary.to_str().unwrap(), Duration::from_millis(600)), work)
    }

    #[test]
    fn a_translation_passes_the_budget_and_produces_the_program() {
        let (_dir, t, work) = translator("echo \"args: $@\"; echo 'problem: x' ; echo '{}' > program.json");
        match t.translate("sig", &work, &files(&[])) {
            Outcome::Translated { problems_output } => {
                assert!(problems_output.contains("build "), "{problems_output}");
                assert!(problems_output.contains("--allow-problems --max-memory 384"), "{problems_output}");
                assert!(problems_output.contains("problem: x"));
            }
            other => panic!("{other:?}"),
        }
        assert!(work.join("program.json").exists());
    }

    #[test]
    fn running_out_of_memory_is_not_retried_until_there_is_room() {
        let (_dir, t, work) = translator("exit 3");
        const MB: u64 = 1048576;
        let at_200 = vec![("/sys/fs/cgroup/memory.max", Box::leak((224 * MB).to_string().into_boxed_str()) as &str), ("/sys/fs/cgroup/memory.current", "0")];
        assert!(matches!(t.translate("sig", &work, &files(&at_200)), Outcome::Failed { code: Some(3), .. }));
        assert_eq!(t.translate("sig", &work, &files(&at_200)), Outcome::OutOfMemoryBefore(200), "the same limit fails the same way");
        let at_240 = vec![("/sys/fs/cgroup/memory.max", Box::leak((264 * MB).to_string().into_boxed_str()) as &str), ("/sys/fs/cgroup/memory.current", "0")];
        assert!(matches!(t.translate("sig", &work, &files(&at_240)), Outcome::Failed { code: Some(3), .. }), "room for 32 MiB more: tried again");
        assert!(matches!(t.translate("other", &work, &files(&at_200)), Outcome::Failed { .. }), "another signature has its own history");
    }

    #[test]
    fn too_little_memory_does_not_start_the_translator_at_all() {
        let (_dir, t, work) = translator("touch started; echo '{}' > program.json");
        let starved = vec![("/sys/fs/cgroup/memory.max", "52428800"), ("/sys/fs/cgroup/memory.current", "0")];
        assert_eq!(t.translate("sig", &work, &files(&starved)), Outcome::TooLittleMemory);
        assert!(!work.join("started").exists());
    }

    #[test]
    fn a_translator_past_its_timeout_is_killed_and_reported() {
        let (_dir, t, work) = translator("sleep 30");
        let started = Instant::now();
        let outcome = t.translate("sig", &work, &files(&[]));
        assert!(matches!(outcome, Outcome::Failed { code: None, .. }), "{outcome:?}");
        assert!(started.elapsed() < Duration::from_secs(5));
    }

    #[test]
    fn a_translator_that_exits_zero_without_a_program_is_a_failure_and_one_at_a_time_holds() {
        let (_dir, t, work) = translator("echo done");
        assert!(matches!(t.translate("sig", &work, &files(&[])), Outcome::Failed { code: Some(0), .. }));
        // Two translations never overlap: the second waits for the gate.
        let (_d2, slow, work2) = translator("sleep 0.3; echo '{}' > program.json");
        let slow = std::sync::Arc::new(slow);
        let first = { let s = slow.clone(); let w = work2.clone(); std::thread::spawn(move || { let at = Instant::now(); s.translate("a", &w, &files(&[])); at }) };
        std::thread::sleep(Duration::from_millis(50));
        let begun = Instant::now();
        slow.translate("b", &work2, &files(&[]));
        assert!(begun.elapsed() >= Duration::from_millis(200), "waited for the first");
        first.join().unwrap();
    }
}
