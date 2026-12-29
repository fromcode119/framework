//! When a theme's program is translated and with how much memory; the translator itself is a process of its own
//! (`translator_guest`), so what it parses is gone when it exits and the server never holds it. One translation runs at a time, each with the memory the container
//! has free now; a site that needs more is not translated (it renders in Node) and is not retried until there is room.

use std::collections::HashMap;
use std::fs;
use std::path::Path;
use std::sync::Mutex;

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

/// How one run of the translator ended: its exit code (None: it did not run to its end), what it printed, and what it
/// said on its error stream or why it did not finish.
pub struct Ran {
    pub code: Option<i32>,
    pub printed: String,
    pub said: String,
}

#[derive(Default)]
pub struct Translator {
    /// One translation at a time.
    gate: Mutex<()>,
    /// By signature: the limit a translation ran out of memory at.
    out_of_memory_at: Mutex<HashMap<String, u64>>,
}

impl Translator {
    /// `run` runs the translator once with the memory it is given, and leaves `program.json` in `work`.
    pub fn translate(&self, signature: &str, work: &Path, read: &dyn Fn(&str) -> Option<String>, run: &dyn Fn(u64) -> Ran) -> Outcome {
        let _one_at_a_time = self.gate.lock().unwrap();
        let Some(limit) = limit_mb(read) else { return Outcome::TooLittleMemory };
        if let Some(&failed_at) = self.out_of_memory_at.lock().unwrap().get(signature) {
            if limit < failed_at + RETRY_MARGIN_MB {
                return Outcome::OutOfMemoryBefore(failed_at);
            }
        }
        let Ran { code, printed, said } = run(limit);
        if code == Some(0) && work.join("program.json").is_file() {
            self.out_of_memory_at.lock().unwrap().remove(signature);
            // The problem list is what the translator printed; what it said on its error stream is not part of it.
            return Outcome::Translated { problems_output: printed };
        }
        if code == Some(OUT_OF_MEMORY_EXIT) {
            self.out_of_memory_at.lock().unwrap().insert(signature.to_string(), limit);
        }
        let last_output = format!("{printed}{said}").lines().rev().find(|l| !l.trim().is_empty()).unwrap_or("").to_string();
        Outcome::Failed { code, last_output }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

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

    fn ran(code: i32, printed: &str) -> Ran {
        Ran { code: Some(code), printed: printed.into(), said: String::new() }
    }

    fn at(mb: u64) -> Vec<(&'static str, &'static str)> {
        vec![("/sys/fs/cgroup/memory.max", Box::leak(((mb + RESERVE_MB) << 20).to_string().into_boxed_str())), ("/sys/fs/cgroup/memory.current", "0")]
    }

    #[test]
    fn a_translation_is_given_the_budget_and_produces_the_program() {
        let work = tempfile::tempdir().unwrap();
        let program = |limit: u64| { fs::write(work.path().join("program.json"), "{}").unwrap(); ran(0, &format!("problem: x, {limit}")) };
        assert_eq!(Translator::default().translate("sig", work.path(), &files(&[]), &program), Outcome::Translated { problems_output: "problem: x, 384".into() });
    }

    #[test]
    fn running_out_of_memory_is_not_retried_until_there_is_room() {
        let (t, work) = (Translator::default(), tempfile::tempdir().unwrap());
        let run = |signature: &str, mb: u64| t.translate(signature, work.path(), &files(&at(mb)), &|_| ran(OUT_OF_MEMORY_EXIT, ""));
        assert!(matches!(run("sig", 200), Outcome::Failed { code: Some(3), .. }));
        assert_eq!(run("sig", 200), Outcome::OutOfMemoryBefore(200), "the same limit fails the same way");
        assert!(matches!(run("sig", 240), Outcome::Failed { code: Some(3), .. }), "room for 32 MiB more: tried again");
        assert!(matches!(run("other", 200), Outcome::Failed { .. }), "another signature has its own history");
    }

    #[test]
    fn too_little_memory_does_not_start_the_translator_at_all() {
        let work = tempfile::tempdir().unwrap();
        assert_eq!(Translator::default().translate("sig", work.path(), &files(&at(FLOOR_MB - 1)), &|_| panic!("started")), Outcome::TooLittleMemory);
    }

    #[test]
    fn an_exit_of_zero_without_a_program_is_a_failure_that_says_the_last_line() {
        let work = tempfile::tempdir().unwrap();
        let outcome = Translator::default().translate("sig", work.path(), &files(&[]), &|_| Ran { code: Some(0), printed: "done\n".into(), said: "why\n\n".into() });
        assert_eq!(outcome, Outcome::Failed { code: Some(0), last_output: "why".into() });
    }
}
