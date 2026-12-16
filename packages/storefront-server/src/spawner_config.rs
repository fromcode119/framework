//! What the launcher tells the server about the privileged spawner, read from the environment it starts the
//! server with. Nothing here has a default: a value that is absent is an error when a spawner was asked for,
//! and no spawner is started when none was asked for.

use crate::service::Trust;
use std::path::PathBuf;

/// Where the spawner makes guest directories.
pub const RUNTIME_DIR: &str = "FC_SPAWNER_RUNTIME_DIR";
/// The name of the user the server runs as once the spawner has been forked (the same name the Node launcher
/// drops to); its numbers are read from the system's user database, not passed twice.
pub const APP_USER: &str = "FC_SPAWNER_APP_USER";
/// Colon-separated: directories a guest may be given are strictly below one of these.
pub const DATA_ROOTS: &str = "FC_SPAWNER_DATA_ROOTS";
/// Colon-separated: a program may start in one of these or below one.
pub const CWD_ROOTS: &str = "FC_SPAWNER_CWD_ROOTS";

/// The user's numbers from the system's user database.
pub fn lookup_user(name: &str) -> Option<(u32, u32)> {
    let name = std::ffi::CString::new(name).ok()?;
    let mut buffer = vec![0u8; 4096];
    let mut record: libc::passwd = unsafe { std::mem::zeroed() };
    let mut found: *mut libc::passwd = std::ptr::null_mut();
    let status = unsafe { libc::getpwnam_r(name.as_ptr(), &mut record, buffer.as_mut_ptr() as *mut libc::c_char, buffer.len(), &mut found) };
    if status != 0 || found.is_null() { None } else { Some((record.pw_uid, record.pw_gid)) }
}

#[derive(Debug, PartialEq)]
pub struct SpawnerConfig {
    pub runtime_dir: PathBuf,
    pub app_uid: u32,
    pub app_gid: u32,
    pub trust: TrustRoots,
}

#[derive(Debug, PartialEq)]
pub struct TrustRoots {
    pub data_roots: Vec<PathBuf>,
    pub cwd_roots: Vec<PathBuf>,
}

impl TrustRoots {
    pub fn into_trust(self) -> Trust {
        Trust { data_roots: self.data_roots, cwd_roots: self.cwd_roots }
    }
}

/// None when no runtime directory was given (no spawner asked for); an error when one was given but the rest is missing or unusable.
pub fn read(env: &dyn Fn(&str) -> Option<String>, user: &dyn Fn(&str) -> Option<(u32, u32)>) -> Result<Option<SpawnerConfig>, String> {
    let Some(runtime) = env(RUNTIME_DIR).filter(|v| !v.is_empty()) else { return Ok(None) };
    let name = env(APP_USER).filter(|v| !v.is_empty()).ok_or_else(|| format!("{APP_USER} is required when {RUNTIME_DIR} is set"))?;
    let (app_uid, app_gid) = user(&name).ok_or_else(|| format!("{APP_USER}: there is no user \"{name}\""))?;
    let roots = |name: &str| -> Result<Vec<PathBuf>, String> {
        let value = env(name).ok_or_else(|| format!("{name} is required when {RUNTIME_DIR} is set"))?;
        let list: Vec<PathBuf> = value.split(':').filter(|part| !part.is_empty()).map(PathBuf::from).collect();
        if list.is_empty() { return Err(format!("{name} names no directory")); }
        if let Some(bad) = list.iter().find(|p| !p.is_absolute()) { return Err(format!("{name}: {} is not absolute", bad.display())); }
        Ok(list)
    };
    if !PathBuf::from(&runtime).is_absolute() {
        return Err(format!("{RUNTIME_DIR}: {runtime} is not absolute"));
    }
    Ok(Some(SpawnerConfig {
        runtime_dir: PathBuf::from(runtime),
        app_uid,
        app_gid,
        trust: TrustRoots { data_roots: roots(DATA_ROOTS)?, cwd_roots: roots(CWD_ROOTS)? },
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn env<'a>(pairs: &'a [(&'a str, &'a str)]) -> impl Fn(&str) -> Option<String> + 'a {
        move |key| pairs.iter().find(|(k, _)| *k == key).map(|(_, v)| v.to_string())
    }

    fn users(name: &str) -> Option<(u32, u32)> {
        (name == "node").then_some((1000, 1001))
    }

    #[test]
    fn no_runtime_dir_means_no_spawner_was_asked_for() {
        assert_eq!(read(&env(&[]), &users), Ok(None));
        assert_eq!(read(&env(&[(APP_USER, "node")]), &users), Ok(None));
    }

    #[test]
    fn a_spawner_that_was_asked_for_needs_every_value_and_has_no_defaults() {
        let full = [(RUNTIME_DIR, "/run/fromcode"), (APP_USER, "node"), (DATA_ROOTS, "/app/data/plugins:/app/data/themes"), (CWD_ROOTS, "/app")];
        let config = read(&env(&full), &users).unwrap().unwrap();
        assert_eq!((config.app_uid, config.app_gid), (1000, 1001), "the user's numbers come from the user database");
        assert_eq!(config.trust.data_roots, vec![PathBuf::from("/app/data/plugins"), PathBuf::from("/app/data/themes")]);
        for missing in [APP_USER, DATA_ROOTS, CWD_ROOTS] {
            let partial: Vec<(&str, &str)> = full.iter().copied().filter(|(k, _)| *k != missing).collect();
            assert!(read(&env(&partial), &users).unwrap_err().contains(missing), "{missing}");
        }
    }

    #[test]
    fn unusable_values_are_refused() {
        let base = [(RUNTIME_DIR, "/run/fromcode"), (APP_USER, "node"), (DATA_ROOTS, "/app/data"), (CWD_ROOTS, "/app")];
        let with = |key: &str, value: &'static str| -> Vec<(&str, &str)> { base.iter().map(|(k, v)| if *k == key { (*k, value) } else { (*k, *v) }).collect() };
        assert!(read(&env(&with(RUNTIME_DIR, "run")), &users).is_err());
        assert!(read(&env(&with(APP_USER, "nobody-here")), &users).unwrap_err().contains("no user"));
        assert!(read(&env(&with(DATA_ROOTS, "")), &users).is_err());
        assert!(read(&env(&with(CWD_ROOTS, "app")), &users).is_err());
    }

    #[test]
    fn root_is_found_in_the_real_user_database_and_a_made_up_name_is_not() {
        assert_eq!(lookup_user("root"), Some((0, 0)));
        assert_eq!(lookup_user("no-such-user-fc"), None);
    }
}
