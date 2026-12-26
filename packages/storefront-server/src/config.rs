//! What the storefront front is started with, read from the container's environment and its command line. Nothing is
//! handed over by another process: the front is the storefront's only server.
//!
//!   storefront-server [--app /app/packages/frontend] [--listen 0.0.0.0:3000]
//!
//! - `PORT`: the public port when no `--listen` is given (3000).
//! - `INTERNAL_API_URL`: where the api is on the private network (`http://api:3000`). The api's paths below are the
//!   framework's own (`RouteConstants` and `SystemApiPaths`; a test of the TypeScript side holds the two together).
//! - `INTERNAL_SERVICE_SECRET`: what authenticates the front to the api; unset, it is the file the api writes it to,
//!   `data/internal/internal-service-secret` beside the packages.
//! - `FC_SPAWNER_*`: the privileged spawner's settings (`spawner_config`); unset, the ones the images use
//!   (`SystemConstants.PROCESS_ISOLATION`, `SpawnerTrust.configured`).

use std::path::{Path, PathBuf};

pub const PLAN_PATH: &str = "/api/internal/document-plan";
pub const ROUTING_PATH: &str = "/api/internal/routing";
pub const RENDERERS_PATH: &str = "/api/internal/site-renderers";
pub const REVISIONS_PATH: &str = "/api/internal/content-revisions";
pub const OPEN_PAGES_PATH: &str = "/api/internal/open-pages";
pub const SITE_CONFIG_PATH: &str = "/api/system/frontend";

const API_URL: &str = "INTERNAL_API_URL";
const DEFAULT_API_URL: &str = "http://api:3000";
const DEFAULT_APP: &str = "/app/packages/frontend";
const DEFAULT_PORT: &str = "3000";
const RUNTIME_DIR: &str = "/run/fromcode";
const APP_USER: &str = "node";
/// Under the data directory: the file the api writes the internal secret to (`InternalServiceSecretFile`).
const SECRET_FILE: &str = "internal/internal-service-secret";

pub struct Config {
    /// The storefront's directory in the framework (`packages/frontend`).
    pub app: PathBuf,
    pub listen: String,
    /// The api's address, no trailing slash and no api path.
    pub api: String,
    /// The internal secret the environment holds; None when it is only in `secret_file`.
    pub secret: Option<String>,
    pub secret_file: PathBuf,
}

pub type Env<'a> = &'a dyn Fn(&str) -> Option<String>;

fn set(env: Env, key: &str) -> Option<String> {
    env(key).map(|v| v.trim().to_string()).filter(|v| !v.is_empty())
}

fn argument(args: &[String], name: &str) -> Option<String> {
    args.iter().position(|a| a == name).and_then(|i| args.get(i + 1)).cloned()
}

/// The storefront's directory the command line names, else the images'.
pub fn app_directory(args: &[String]) -> PathBuf {
    PathBuf::from(argument(args, "--app").unwrap_or_else(|| DEFAULT_APP.into()))
}

/// The framework's root: two directories above the storefront's.
fn root(app: &Path) -> &Path {
    app.parent().and_then(Path::parent).unwrap_or_else(|| Path::new("/app"))
}

impl Config {
    pub fn read(args: &[String], env: Env) -> Result<Config, String> {
        let app = app_directory(args);
        let listen = argument(args, "--listen").unwrap_or_else(|| format!("0.0.0.0:{}", set(env, "PORT").unwrap_or_else(|| DEFAULT_PORT.into())));
        let given = set(env, API_URL).unwrap_or_else(|| DEFAULT_API_URL.into());
        let trimmed = given.trim_end_matches('/');
        // An address given with the api path on it names the same api.
        let api = trimmed.strip_suffix("/api/v1").or_else(|| trimmed.strip_suffix("/api")).unwrap_or(trimmed);
        if !api.starts_with("http://") {
            return Err(format!("{API_URL}: {given} is not an http:// address (the api is on the private network)"));
        }
        let secret_file = root(&app).join("data").join(SECRET_FILE);
        Ok(Config { api: api.to_string(), secret: set(env, "INTERNAL_SERVICE_SECRET"), secret_file, listen, app })
    }

    /// The internal secret now: the environment's, else the file's. None while the api has not written it yet.
    pub fn secret_now(&self) -> Option<String> {
        self.secret.clone().or_else(|| std::fs::read_to_string(&self.secret_file).ok().map(|s| s.trim().to_string()).filter(|s| !s.is_empty()))
    }

    pub fn url(&self, path: &str) -> String {
        format!("{}{path}", self.api)
    }
}

/// The spawner's settings: what the environment says, else what the images are built with.
#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
pub fn spawner_setting(key: &str, app: &Path, env: Env) -> Option<String> {
    let root = root(app);
    set(env, key).or_else(|| match key {
        "FC_SPAWNER_RUNTIME_DIR" => Some(RUNTIME_DIR.to_string()),
        "FC_SPAWNER_APP_USER" => Some(APP_USER.to_string()),
        "FC_SPAWNER_DATA_ROOTS" => Some(root.join("data").join("plugins").to_string_lossy().to_string()),
        "FC_SPAWNER_CWD_ROOTS" => Some(format!("{}:{RUNTIME_DIR}", root.display())),
        _ => None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn args(list: &[&str]) -> Vec<String> {
        list.iter().map(|s| s.to_string()).collect()
    }

    fn env<'a>(pairs: &'a [(&'a str, &'a str)]) -> impl Fn(&str) -> Option<String> + 'a {
        move |key| pairs.iter().find(|(k, _)| *k == key).map(|(_, v)| v.to_string())
    }

    #[test]
    fn with_nothing_set_it_is_the_container_the_images_build() {
        let config = Config::read(&args(&["storefront-server"]), &env(&[])).unwrap();
        assert_eq!((config.listen.as_str(), config.api.as_str()), ("0.0.0.0:3000", "http://api:3000"));
        assert_eq!(config.app, PathBuf::from("/app/packages/frontend"));
        assert_eq!(config.secret_file, PathBuf::from("/app/data/internal/internal-service-secret"));
        assert_eq!(config.secret, None);
        assert_eq!(config.url(PLAN_PATH), "http://api:3000/api/internal/document-plan");
        assert_eq!(spawner_setting("FC_SPAWNER_DATA_ROOTS", &config.app, &env(&[])).as_deref(), Some("/app/data/plugins"));
        assert_eq!(spawner_setting("FC_SPAWNER_CWD_ROOTS", &config.app, &env(&[])).as_deref(), Some("/app:/run/fromcode"));
        assert_eq!(spawner_setting("FC_SPAWNER_APP_USER", &config.app, &env(&[])).as_deref(), Some("node"));
    }

    #[test]
    fn the_environment_and_the_flags_say_otherwise() {
        let set = [("PORT", "3002"), ("INTERNAL_API_URL", "http://api.internal:3000/api/v1/"), ("INTERNAL_SERVICE_SECRET", " s "), ("FC_SPAWNER_APP_USER", "web")];
        let config = Config::read(&args(&["x", "--app", "/srv/fw/packages/frontend"]), &env(&set)).unwrap();
        assert_eq!((config.listen.as_str(), config.api.as_str(), config.secret_now().as_deref()), ("0.0.0.0:3002", "http://api.internal:3000", Some("s")));
        assert_eq!(config.secret_file, PathBuf::from("/srv/fw/data/internal/internal-service-secret"));
        assert_eq!(spawner_setting("FC_SPAWNER_APP_USER", &config.app, &env(&set)).as_deref(), Some("web"));
        assert_eq!(Config::read(&args(&["x", "--listen", "127.0.0.1:9"]), &env(&set)).unwrap().listen, "127.0.0.1:9");
        assert!(Config::read(&args(&["x"]), &env(&[("INTERNAL_API_URL", "https://api.example")])).is_err());
    }

    #[test]
    fn a_secret_the_api_wrote_is_read_when_the_environment_has_none() {
        let dir = tempfile::tempdir().unwrap();
        let app = dir.path().join("packages/frontend");
        let config = Config::read(&args(&["x", "--app", app.to_str().unwrap()]), &env(&[])).unwrap();
        assert_eq!(config.secret_now(), None, "not written yet");
        std::fs::create_dir_all(dir.path().join("data/internal")).unwrap();
        std::fs::write(&config.secret_file, "from-the-api\n").unwrap();
        assert_eq!(config.secret_now().as_deref(), Some("from-the-api"));
    }
}
