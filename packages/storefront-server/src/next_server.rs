//! The container's command is this binary whichever server the deployment runs. Unless `FRONTEND_SERVER` is `front`,
//! it replaces itself with the Next server's launcher (`app-launcher-main`), which then is exactly the process the
//! container would have started: same pid, same user, same environment.

use std::path::Path;

const FRONT: &str = "front";
const LAUNCHER: &str = "../core/dist/process/app-launcher-main.js";

/// Whether `FRONTEND_SERVER` asks for this server rather than Next.
pub fn is_front(setting: Option<&str>) -> bool {
    setting.is_some_and(|value| value.trim().eq_ignore_ascii_case(FRONT))
}

/// Becomes the Next launcher, run from the storefront's directory. Returns only when that could not be done: why.
pub fn run(app: &Path) -> String {
    use std::os::unix::process::CommandExt;
    let error = std::process::Command::new("node").args([LAUNCHER, "--app", "frontend", "--hostname", "0.0.0.0"]).current_dir(app).exec();
    format!("cannot start the Next server in {}: {error}", app.display())
}

#[cfg(test)]
mod tests {
    use super::is_front;

    #[test]
    fn only_front_asks_for_this_server() {
        assert!(is_front(Some("front")) && is_front(Some(" Front ")));
        for next in [None, Some(""), Some("next"), Some("direct"), Some("frontal")] {
            assert!(!is_front(next), "{next:?}");
        }
    }
}
