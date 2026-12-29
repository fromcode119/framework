//! The translator, run in a guest of its own (`ProgramTranslator` in Node). What it reads was written by whoever made the
//! theme, so it is held as the guest that will draw the theme is: a user of its own, an empty environment, no network, a
//! bound on memory and disk, nothing to write but its own directory. The app then takes the program out of that
//! directory (`guest_output`) and believes nothing else in it.
//!
//! One translation runs at a time, so they share one user; the spawner deletes what each wrote as it stops it.

use crate::build::Ran;
use crate::guest_output::{self, Allowance};
use crate::service::{Client, SpawnOrder};
use crate::watchdog::Limits;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::{Duration, Instant};

const ID: &str = "front-translate";
/// The last of the guest users; the hosts are given the ones before it (`program_host`).
pub const UID: u32 = 21999;
const POLL: Duration = Duration::from_millis(10);
/// What the translator holds beside the memory it counts and stops itself at (`ThemeRenderLimits`).
const OVERHEAD_MB: u64 = 64;
const PROGRAM_MB: u64 = 256;
const MAX_FILES: u64 = 20_000;
pub const MAX_TASKS: u64 = 128;
const PRINTED: u64 = 1 << 20;

/// `$1` the directory it writes into, `$2` the translator, `$3` the build, `$4` the memory limit, `$5` the prelude.
///
/// The translator writes the prelude's place relative to the program, and the program is run from elsewhere, so the link
/// is made absolute before the index (`image`) is written for it. Without an index the program still runs: it is then
/// made in memory. `finished`, with the exit code, is written last; the guest then waits to be stopped.
const SCRIPT: &str = r#"umask 022
mkdir "$1" && cd "$1" || exit 1
"$2" build "$3" --allow-problems --max-memory "$4" > printed 2> said
code=$?
if [ "$code" = 0 ] && [ -f program.json ]; then
  sed -i "0,/\"link\":\"[^\"]*\"/s||\"link\":\"$5\"|" program.json && "$2" image program.json > /dev/null 2> unindexed && rm -f unindexed
fi
echo "$code" > finishing && mv finishing finished
exec sleep 600
"#;

pub struct TranslatorGuest {
    client: Arc<Client>,
    app: PathBuf,
    translator: PathBuf,
    prelude: PathBuf,
    timeout: Duration,
}

impl TranslatorGuest {
    pub fn new(client: Arc<Client>, app: &Path, translator: &Path, prelude: &Path, timeout: Duration) -> TranslatorGuest {
        TranslatorGuest { client, app: app.to_path_buf(), translator: translator.to_path_buf(), prelude: prelude.to_path_buf(), timeout }
    }

    /// One run with `limit_mb` of memory. `put` writes what it reads (`build.json` among it) into the first directory
    /// it is given, naming the second as where the program goes; the program is left in `into`.
    pub fn run(&self, put: &dyn Fn(&Path, &Path) -> Result<(), String>, limit_mb: u64, into: &Path) -> Ran {
        let ran = self.attempt(put, limit_mb, into);
        let _ = self.client.kill(ID);
        ran.unwrap_or_else(|error| Ran { code: None, printed: String::new(), said: error })
    }

    fn attempt(&self, put: &dyn Fn(&Path, &Path) -> Result<(), String>, limit_mb: u64, into: &Path) -> Result<Ran, String> {
        let (host, guest) = self.client.prepare(ID, UID, UID)?;
        self.translate(put, limit_mb, into, &host, &guest.join("out"))
    }

    fn translate(&self, put: &dyn Fn(&Path, &Path) -> Result<(), String>, limit_mb: u64, into: &Path, host: &Path, out: &Path) -> Result<Ran, String> {
        put(host, out)?;
        let text = |path: &Path| path.to_string_lossy().to_string();
        self.client.spawn(&SpawnOrder {
            id: ID.into(),
            executable: "/bin/sh".into(),
            args: vec!["-c".into(), SCRIPT.into(), "translate".into(), text(out), text(&self.translator), text(&host.join("build.json")), limit_mb.to_string(), text(&self.prelude)],
            uid: UID,
            gid: UID,
            max_tasks: MAX_TASKS,
            cwd: Some(text(&self.app)),
            writable: vec![],
            limits: Limits { memory_mb: (limit_mb + OVERHEAD_MB) as f64, disk_mb: PROGRAM_MB as f64, ..Limits::default() },
        })?;
        let started = Instant::now();
        let code = loop {
            let finished = guest_output::text(out, "finished", 16);
            if !finished.is_empty() {
                break finished.trim().parse::<i32>().ok();
            }
            if started.elapsed() > self.timeout {
                return Err(format!("did not finish in {} s", self.timeout.as_secs_f64()));
            }
            if started.elapsed() > Duration::from_millis(500) && crate::spawner::running_pids_of(UID).is_empty() {
                return Err("stopped before it finished".into());
            }
            std::thread::sleep(POLL);
        };
        if code == Some(0) {
            let wanted = |name: &str| name == "program.json" || name.starts_with("program.json.") || name == "program.data";
            guest_output::collect(out, &wanted, into, &mut Allowance { bytes: PROGRAM_MB << 20, files: MAX_FILES })?;
            let unindexed = guest_output::text(out, "unindexed", 300);
            if !unindexed.is_empty() {
                eprintln!("[storefront-server] native program index not written: {}", unindexed.trim());
            }
        }
        Ok(Ran { code, printed: guest_output::text(out, "printed", PRINTED), said: guest_output::text(out, "said", PRINTED) })
    }
}
