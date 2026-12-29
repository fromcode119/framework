//! Takes what a guest left in its own directory, as the app (`GuestOutputCollector` in Node): copies of plain files, within
//! a bound. The guest owns that directory and may still be running, so nothing in it is believed: every name is opened
//! relative to its parent's descriptor and never through a link, so one swapped in between two steps is refused.

use std::ffi::{CString, OsStr};
use std::fs::{self, File};
use std::io::{self, Read, Seek, SeekFrom, Write};
use std::os::fd::{AsRawFd, FromRawFd};
use std::os::unix::ffi::OsStrExt;
use std::os::unix::fs::{OpenOptionsExt, PermissionsExt};
use std::path::Path;

const DEPTH: usize = 8;

/// What may still be taken.
pub struct Allowance {
    pub bytes: u64,
    pub files: u64,
}

/// `O_NONBLOCK`: a named pipe in a file's place is refused instead of waited on.
fn open_at(parent: Option<&File>, name: &OsStr, directory: bool) -> io::Result<File> {
    let name = CString::new(name.as_bytes())?;
    let kind = if directory { libc::O_DIRECTORY } else { libc::O_NONBLOCK };
    let fd = unsafe { libc::openat(parent.map_or(libc::AT_FDCWD, |p| p.as_raw_fd()), name.as_ptr(), libc::O_RDONLY | libc::O_NOFOLLOW | libc::O_CLOEXEC | kind) };
    if fd < 0 {
        return Err(io::Error::last_os_error());
    }
    let file = unsafe { File::from_raw_fd(fd) };
    if !directory && !file.metadata()?.is_file() {
        return Err(io::Error::new(io::ErrorKind::InvalidData, "not a plain file"));
    }
    Ok(file)
}

/// The last `max` bytes of the text file `name` in `dir`; empty when there is no plain file there.
pub fn text(dir: &Path, name: &str, max: u64) -> String {
    let read = || -> io::Result<String> {
        let mut file = open_at(Some(&open_at(None, dir.as_os_str(), true)?), OsStr::new(name), false)?;
        file.seek(SeekFrom::Start(file.metadata()?.len().saturating_sub(max)))?;
        let mut bytes = Vec::new();
        file.take(max).read_to_end(&mut bytes)?;
        Ok(String::from_utf8_lossy(&bytes).into_owned())
    };
    read().unwrap_or_default()
}

/// Copies the entries of `dir` that `wanted` names (files or directory trees) into `into`, which exists.
pub fn collect(dir: &Path, wanted: &dyn Fn(&str) -> bool, into: &Path, allowance: &mut Allowance) -> Result<(), String> {
    let source = open_at(None, dir.as_os_str(), true).map_err(|e| format!("{}: {e}", dir.display()))?;
    copy(&source, into, Some(wanted), allowance, 0)
}

fn copy(source: &File, into: &Path, wanted: Option<&dyn Fn(&str) -> bool>, allowance: &mut Allowance, depth: usize) -> Result<(), String> {
    if depth > DEPTH {
        return Err("directories nested too deep".into());
    }
    let listed = fs::read_dir(format!("/proc/self/fd/{}", source.as_raw_fd())).map_err(|e| e.to_string())?;
    for entry in listed {
        let entry = entry.map_err(|e| e.to_string())?;
        let name = entry.file_name();
        if wanted.is_some_and(|wanted| !name.to_str().is_some_and(wanted)) {
            continue;
        }
        let failed = |e: io::Error| format!("{}: {e}", name.to_string_lossy());
        allowance.files = allowance.files.checked_sub(1).ok_or("too many files")?;
        let target = into.join(&name);
        if entry.file_type().map_err(failed)?.is_dir() {
            let child = open_at(Some(source), &name, true).map_err(failed)?;
            fs::create_dir(&target).and_then(|_| fs::set_permissions(&target, fs::Permissions::from_mode(0o755))).map_err(failed)?;
            copy(&child, &target, None, allowance, depth + 1)?;
            continue;
        }
        let mut file = open_at(Some(source), &name, false).map_err(failed)?;
        let mut out = fs::OpenOptions::new().write(true).create_new(true).mode(0o644).custom_flags(libc::O_NOFOLLOW).open(&target).map_err(failed)?;
        // In pieces, counted as it goes: the file may grow while it is read, and this server stays small.
        let mut piece = [0u8; 32 * 1024];
        loop {
            let read = file.read(&mut piece).map_err(failed)?;
            if read == 0 {
                break;
            }
            allowance.bytes = allowance.bytes.checked_sub(read as u64).ok_or("too large")?;
            out.write_all(&piece[..read]).map_err(failed)?;
        }
        out.set_permissions(fs::Permissions::from_mode(0o644)).map_err(failed)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn plain_files_are_taken_and_a_link_or_too_much_is_refused() {
        let (from, into) = (tempfile::tempdir().unwrap(), tempfile::tempdir().unwrap());
        fs::create_dir(from.path().join("program.data")).unwrap();
        fs::write(from.path().join("program.data/1.js"), "one").unwrap();
        fs::write(from.path().join("program.json"), "{}").unwrap();
        fs::write(from.path().join("other"), "x").unwrap();
        let wanted = |name: &str| name.starts_with("program.");
        collect(from.path(), &wanted, into.path(), &mut Allowance { bytes: 100, files: 10 }).unwrap();
        assert_eq!(fs::read_to_string(into.path().join("program.data/1.js")).unwrap(), "one");
        assert!(!into.path().join("other").exists());
        let refused = |bytes: u64, files: u64| {
            let into = tempfile::tempdir().unwrap();
            collect(from.path(), &wanted, into.path(), &mut Allowance { bytes, files }).is_err()
        };
        assert!(refused(4, 10), "past its bytes");
        assert!(refused(100, 2), "past its files");
        std::os::unix::fs::symlink("/etc/passwd", from.path().join("program.json.link")).unwrap();
        assert!(refused(1 << 20, 10), "a link is not followed");
        std::os::unix::fs::symlink("/etc/passwd", from.path().join("said")).unwrap();
        assert_eq!(text(from.path(), "said", 100), "");
        assert_eq!(text(from.path(), "program.json", 1), "}");
    }
}
