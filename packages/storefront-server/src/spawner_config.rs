//! What the launcher tells the server about the privileged spawner, read from the environment it starts the
//! server with. Nothing here has a default: a value that is absent is an error when a spawner was asked for,
//! and no spawner is started when none was asked for.

use crate::service::Trust;
use std::path::PathBuf;

/// Where the spawner makes guest directories.
pub const RUNTIME_DIR: &str = "FC_SPAWNER_RUNTIME_DIR";
/// The user and group the server itself runs as after the spawner has been forked.
pub const APP_UID: &str = "FC_SPAWNER_APP_UID";
pub const APP_GID: &str = "FC_SPAWNER_APP_GID";
/// Colon-separated: directories a guest may be given are strictly below one of these.
pub const DATA_ROOTS: &str = "FC_SPAWNER_DATA_ROOTS";
/// Colon-separated: a program may start in one of these or below one.
pub const CWD_ROOTS: &str = "FC_SPAWNER_CWD_ROOTS";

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
pub fn read(env: &dyn Fn(&str) -> Option<String>) -> Result<Option<SpawnerConfig>, String> {
    let Some(runtime) = env(RUNTIME_DIR).filter(|v| !v.is_empty()) else { return Ok(None) };
    let id = |name: &str| -> Result<u32, String> {
        env(name).ok_or_else(|| format!("{name} is required when {RUNTIME_DIR} is set"))?.trim().parse::<u32>().map_err(|_| format!("{name} is not a number"))
    };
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
        app_uid: id(APP_UID)?,
        app_gid: id(APP_GID)?,
        trust: TrustRoots { data_roots: roots(DATA_ROOTS)?, cwd_roots: roots(CWD_ROOTS)? },
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn env<'a>(pairs: &'a [(&'a str, &'a str)]) -> impl Fn(&str) -> Option<String> + 'a {
        move |key| pairs.iter().find(|(k, _)| *k == key).map(|(_, v)| v.to_string())
    }

    #[test]
    fn no_runtime_dir_means_no_spawner_was_asked_for() {
        assert_eq!(read(&env(&[])), Ok(None));
        assert_eq!(read(&env(&[(APP_UID, "1000")])), Ok(None));
    }

    #[test]
    fn a_spawner_that_was_asked_for_needs_every_value_and_has_no_defaults() {
        let full = [(RUNTIME_DIR, "/run/fromcode"), (APP_UID, "1000"), (APP_GID, "1000"), (DATA_ROOTS, "/app/data/plugins:/app/data/themes"), (CWD_ROOTS, "/app")];
        let config = read(&env(&full)).unwrap().unwrap();
        assert_eq!((config.app_uid, config.app_gid), (1000, 1000));
        assert_eq!(config.trust.data_roots, vec![PathBuf::from("/app/data/plugins"), PathBuf::from("/app/data/themes")]);
        for missing in [APP_UID, APP_GID, DATA_ROOTS, CWD_ROOTS] {
            let partial: Vec<(&str, &str)> = full.iter().copied().filter(|(k, _)| *k != missing).collect();
            assert!(read(&env(&partial)).unwrap_err().contains(missing), "{missing}");
        }
    }

    #[test]
    fn unusable_values_are_refused() {
        let base = [(RUNTIME_DIR, "/run/fromcode"), (APP_UID, "1000"), (APP_GID, "1000"), (DATA_ROOTS, "/app/data"), (CWD_ROOTS, "/app")];
        let with = |key: &str, value: &'static str| -> Vec<(&str, &str)> { base.iter().map(|(k, v)| if *k == key { (*k, value) } else { (*k, *v) }).collect() };
        assert!(read(&env(&with(RUNTIME_DIR, "run"))).is_err());
        assert!(read(&env(&with(APP_UID, "node"))).is_err());
        assert!(read(&env(&with(DATA_ROOTS, ""))).is_err());
        assert!(read(&env(&with(CWD_ROOTS, "app"))).is_err());
    }
}
