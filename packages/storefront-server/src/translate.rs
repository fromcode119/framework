//! A generation's program, translated here from the theme's and plugins' server bundles the plan names
//! (`render.generation`): the files `ProgramTranslation` writes for the translator, the translator itself
//! (`build::Translator`, one at a time, with the memory free now), and the program put in place whole, its link to
//! the prelude made absolute and its index written, its problem list beside it.
//!
//! The program is translated without the index of what each plugin provides: a guest of the program measures that
//! (`probe`) and it is sent with every render (`program_host`), so nothing here needs a Node render host.

use crate::build::{Outcome, Translator};
use crate::plan::{Program, Render};
use serde_json::json;
use std::collections::HashMap;
use std::fs;
use std::os::unix::fs::{DirBuilderExt, MetadataExt, PermissionsExt};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Mutex;
use std::time::{Duration, Instant};

/// The prelude, shipped with the storefront build, and the module of it a program calls.
const PRELUDE: &str = "dist-host/lyite-prelude/prelude.json";
const TRANSLATOR: &str = "dist-host/template-renderer";
const WORLD: &str = "@/lib/ssr/program/program-world";
const DOCUMENT: &str = "@/lib/ssr/program/program-document";
const TIMEOUT: Duration = Duration::from_secs(120);
const INDEX_TIMEOUT: Duration = Duration::from_secs(30);
/// A generation whose translation failed is not tried again before this.
const RETRY_AFTER: Duration = Duration::from_secs(60);

pub struct Translation {
    translator: Translator,
    app: PathBuf,
    themes: PathBuf,
    plugins: PathBuf,
    failed_at: Mutex<HashMap<String, Instant>>,
    /// Where a failure is said, for the console (`/internal/native-status`).
    report: std::sync::Arc<crate::native_report::NativeReport>,
    /// One translation at a time; a request for the same generation waits for it rather than starting another.
    running: tokio::sync::Mutex<()>,
}

impl Translation {
    /// What translating needs: the translator and prelude in the app, and the directories the bundles are in
    /// (`THEMES_DIR`, `PLUGINS_DIR`, as the storefront reads them). None when any is missing: nothing is translated here.
    pub fn new(app: &Path, env: &dyn Fn(&str) -> Option<String>, report: std::sync::Arc<crate::native_report::NativeReport>) -> Result<Translation, String> {
        let dir = |key: &str| env(key).map(|v| v.trim().to_string()).filter(|v| !v.is_empty()).map(PathBuf::from).ok_or(format!("{key} is not set"));
        let (themes, plugins) = (dir("THEMES_DIR")?, dir("PLUGINS_DIR")?);
        for needed in [TRANSLATOR, PRELUDE] {
            if !app.join(needed).is_file() {
                return Err(format!("{} is missing", app.join(needed).display()));
            }
        }
        Ok(Translation { translator: Translator::new(&app.join(TRANSLATOR).to_string_lossy(), TIMEOUT), app: app.to_path_buf(), themes, plugins, failed_at: Mutex::new(HashMap::new()), report, running: tokio::sync::Mutex::new(()) })
    }

    /// Whether `ensure` would translate this generation now, and the caller wait for it.
    pub fn would_translate(&self, render: &Render, root: &Path) -> bool {
        render.plugins.is_some() && render.program(root) == Program::Missing && !self.failed_lately(render)
    }

    fn failed_lately(&self, render: &Render) -> bool {
        self.failed_at.lock().unwrap().get(&render.generation_token).is_some_and(|at| at.elapsed() < RETRY_AFTER)
    }

    /// The generation's program under `root`, translated now if no translation left one. Missing when it cannot be:
    /// the plan does not name the plugins, a bundle is not here, or the translation failed (not tried again for a while).
    pub async fn ensure(self: &std::sync::Arc<Self>, render: &Render, root: &Path) -> Program {
        let found = render.program(root);
        if found != Program::Missing || render.plugins.is_none() {
            return found;
        }
        if self.failed_lately(render) {
            return Program::Missing;
        }
        let _one = self.running.lock().await;
        let found = render.program(root);
        if found != Program::Missing {
            return found;
        }
        let (this, render_copy, root_copy) = (self.clone(), render.clone(), root.to_path_buf());
        let outcome = tokio::task::spawn_blocking(move || this.translate(&render_copy, &root_copy)).await.unwrap_or_else(|e| Err(e.to_string()));
        match outcome {
            Ok(()) => {
                self.failed_at.lock().unwrap().remove(&render.generation_token);
                self.report.translation_succeeded(&render.generation_token);
                render.program(root)
            }
            Err(error) => {
                eprintln!("[storefront-server] native program for {} not translated: {error}", render.generation_signature);
                self.failed_at.lock().unwrap().insert(render.generation_token.clone(), Instant::now());
                self.report.translation_failed(&render.generation_token, &error);
                Program::Missing
            }
        }
    }

    fn theme_entry(&self, slug: &str) -> PathBuf {
        self.themes.join(slug).join("ui-ssr").join("entry.mjs")
    }

    fn plugin_entry(&self, slug: &str) -> PathBuf {
        self.plugins.join(slug).join("ui-ssr").join("entry.mjs")
    }

    fn translate(&self, render: &Render, root: &Path) -> Result<(), String> {
        let plugins = render.plugins.as_deref().unwrap_or_default();
        if !render.is_document_only() {
            if !Render::is_slug(&render.theme_slug) {
                return Err(format!("theme {:?} is not a slug", render.theme_slug));
            }
            for entry in std::iter::once(self.theme_entry(&render.theme_slug)).chain(plugins.iter().map(|slug| self.plugin_entry(slug))) {
                if !entry.is_file() {
                    return Err(format!("{} is not here", entry.display()));
                }
            }
        }
        owned_root(root)?;
        let dir = root.join(&render.generation_token);
        // Written beside the final place and moved there whole, so a half-written program is never loaded.
        let work = root.join(format!("{}.{}.work", render.generation_token, std::process::id()));
        let _ = fs::remove_dir_all(&work);
        fs::create_dir_all(&work).map_err(|e| format!("{}: {e}", work.display()))?;
        let result = (|| {
            self.write_build(render, plugins, &work)?;
            let started = Instant::now();
            match self.translator.translate(&render.generation_signature, &work, &crate::build::read_file) {
                Outcome::Translated { problems_output } => {
                    let problems = problems(&problems_output);
                    fs::write(work.join("problems.json"), serde_json::to_vec(&problems).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
                    let _ = fs::remove_dir_all(&dir);
                    fs::rename(&work, &dir).map_err(|e| format!("{}: {e}", dir.display()))?;
                    println!("[storefront-server] native program for {} translated in {} ms", render.generation_signature, started.elapsed().as_millis());
                    if !problems.is_empty() {
                        println!("[storefront-server] native program for {}: {} part(s) lyite.js cannot run, so native does not serve it: {}", render.generation_signature, problems.len(), problems.iter().take(5).cloned().collect::<Vec<_>>().join(" | "));
                    }
                    self.with_absolute_link(&dir.join("program.json"))
                }
                Outcome::TooLittleMemory => Err("too little memory free to translate".into()),
                Outcome::OutOfMemoryBefore(at) => Err(format!("translator ran out of memory at {at} MiB")),
                Outcome::Failed { code, last_output } => Err(format!("exit {}: {last_output}", code.map(|c| c.to_string()).unwrap_or_else(|| "none".into()))),
            }
        })();
        let _ = fs::remove_dir_all(&work);
        result
    }

    /// `entry.ts` (the page, the probe and the boot of the world, with the generation's bundles), `document.ts`, and the translator's
    /// `tsconfig.json` and `build.json`, as `ProgramTranslation` writes them. The document alone has no `entry.ts`.
    fn write_build(&self, render: &Render, plugins: &[String], work: &Path) -> Result<(), String> {
        let quoted = |path: &Path| serde_json::to_string(&path.to_string_lossy()).unwrap_or_default();
        let framework = self.app.parent().and_then(Path::parent).ok_or("the app has no framework directory")?.to_path_buf();
        let themed = !render.is_document_only();
        let mut entry = vec![format!("import {{ ProgramWorld }} from '{WORLD}';"), "const IMPORTS = {".into(), format!("  theme: () => import({}),", quoted(&self.theme_entry(&render.theme_slug))), "  plugins: {".into()];
        for slug in plugins {
            entry.push(format!("    {}: {{ load: () => import({}) }},", serde_json::to_string(slug).unwrap_or_default(), quoted(&self.plugin_entry(slug))));
        }
        entry.extend(["  },".into(), "  provisions: null,".into(), "};".into()]);
        entry.extend(["export function page(request: any): Promise<unknown> {", "  return ProgramWorld.render(request, IMPORTS);", "}", "export function probe(request: any): Promise<unknown> {", "  return ProgramWorld.probe(request, IMPORTS);", "}", "export function boot(request: any): Promise<unknown> {", "  return ProgramWorld.boot(request, IMPORTS);", "}", ""].map(String::from));
        let write = |name: &str, text: String| fs::write(work.join(name), text).map_err(|e| format!("{name}: {e}"));
        if themed {
            write("entry.ts", entry.join("\n"))?;
        }
        write("document.ts", format!("import {{ ProgramDocument }} from '{DOCUMENT}';\nexport function document(request: any): string {{\n  return ProgramDocument.render(request);\n}}\n"))?;
        // Only the bundles are opened: what the prelude exposes is never resolved, and no type library is read.
        write("tsconfig.json", json!({
            "compilerOptions": {
                "module": "esnext", "moduleResolution": "bundler", "target": "esnext", "allowJs": true, "jsx": "react-jsx", "skipLibCheck": true,
                "resolveJsonModule": true, "noLib": true, "types": [], "baseUrl": framework, "paths": { "*": [framework.join("node_modules").join("*")] },
            },
            "include": if themed { vec![work.join("entry.ts"), work.join("document.ts")] } else { vec![work.join("document.ts")] },
        }).to_string())?;
        let mut dirs = vec![framework.clone()];
        if themed {
            dirs.push(self.theme_entry(&render.theme_slug).parent().unwrap_or(Path::new("/")).to_path_buf());
        }
        dirs.extend(plugins.iter().map(|slug| self.plugin_entry(slug).parent().unwrap_or(Path::new("/")).to_path_buf()));
        let mut entries = vec![json!({ "file": "document.ts", "export": "document" })];
        if themed {
            entries.splice(0..0, [json!({ "file": "entry.ts", "export": "page" }), json!({ "file": "entry.ts", "export": "probe" }), json!({ "file": "entry.ts", "export": "boot" })]);
        }
        write("build.json", json!({
            "tsconfig": "tsconfig.json",
            "root": common_root(&dirs),
            "entries": entries,
            "link": self.app.join(PRELUDE),
            "out": "program.json",
        }).to_string())
    }

    /// The program's link to the prelude is made absolute (`program_link`), then the index of where each declaration
    /// sits is written beside it (without it the program still runs, building the index in memory, so a failure there
    /// is only reported).
    fn with_absolute_link(&self, program: &Path) -> Result<(), String> {
        let wanted = serde_json::to_string(&self.app.join(PRELUDE).to_string_lossy()).map_err(|e| e.to_string())?;
        crate::program_link::set(program, &wanted)?;
        let mut index = Command::new(self.app.join(TRANSLATOR));
        index.arg("image").arg(program).stdout(std::process::Stdio::null()).stderr(std::process::Stdio::piped());
        let (mut child, _ours) = crate::reaper::spawn_waited(&mut index).map_err(|e| e.to_string())?;
        let started = Instant::now();
        loop {
            match child.try_wait() {
                Ok(Some(status)) if status.success() => return Ok(()),
                Ok(Some(status)) => {
                    eprintln!("[storefront-server] native program index not written for {}: exit {status}", program.display());
                    return Ok(());
                }
                Ok(None) if started.elapsed() > INDEX_TIMEOUT => {
                    let _ = child.kill();
                    let _ = child.wait();
                    eprintln!("[storefront-server] native program index not written for {}: timed out", program.display());
                    return Ok(());
                }
                Ok(None) => std::thread::sleep(Duration::from_millis(20)),
                Err(error) => return Err(error.to_string()),
            }
        }
    }
}

/// The programs directory, made if absent: this process's own, traversable but not listable or writable by others
/// (a guest reads a program by its path). Refused when it is a link, another user's, or writable by one.
pub fn owned_root(root: &Path) -> Result<(), String> {
    if !root.exists() {
        fs::DirBuilder::new().recursive(true).mode(0o711).create(root).map_err(|e| format!("{}: {e}", root.display()))?;
        fs::set_permissions(root, fs::Permissions::from_mode(0o711)).map_err(|e| e.to_string())?;
    }
    let meta = fs::symlink_metadata(root).map_err(|e| format!("{}: {e}", root.display()))?;
    let own = meta.is_dir() && meta.uid() == unsafe { libc::geteuid() } && meta.mode() & 0o022 == 0;
    if own { Ok(()) } else { Err(format!("{} is not this process's own directory", root.display())) }
}

/// The translator's problem list from what it printed (`ProgramProblems.parse`): each list is a line ending in a colon,
/// not indented, with its entries indented under it.
pub fn problems(output: &str) -> Vec<String> {
    let mut problems = Vec::new();
    let mut in_list = false;
    for line in output.split('\n') {
        if in_list && line.starts_with(char::is_whitespace) && !line.trim().is_empty() {
            problems.push(line.trim().to_string());
            continue;
        }
        in_list = line.trim_end().ends_with(':') && !line.starts_with(char::is_whitespace);
    }
    problems
}

/// The deepest directory holding every one of `dirs`.
fn common_root(dirs: &[PathBuf]) -> String {
    let parts: Vec<Vec<String>> = dirs.iter().map(|d| d.to_string_lossy().split('/').map(str::to_string).collect()).collect();
    let mut common = Vec::new();
    for (i, part) in parts[0].iter().enumerate() {
        if parts.iter().all(|p| p.get(i) == Some(part)) {
            common.push(part.clone());
        } else {
            break;
        }
    }
    let joined = common.join("/");
    if joined.is_empty() { "/".into() } else { joined }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_problem_list_is_the_indented_lines_under_a_heading() {
        let printed = "translated 3 module(s) in 12 ms\n2 part(s) could not be translated:\n  a.ts:1 x\n  b.ts:2 y\nnext line\n";
        assert_eq!(problems(printed), vec!["a.ts:1 x".to_string(), "b.ts:2 y".to_string()]);
        assert!(problems("translated in 1 ms\n").is_empty());
    }

    #[test]
    fn the_root_is_the_deepest_directory_holding_them_all() {
        let dirs = [PathBuf::from("/app"), PathBuf::from("/app/themes/shop/ui-ssr"), PathBuf::from("/app/plugins/a/ui-ssr")];
        assert_eq!(common_root(&dirs), "/app");
        assert_eq!(common_root(&[PathBuf::from("/a/b"), PathBuf::from("/c")]), "/");
    }

    #[test]
    fn the_build_names_the_generations_bundles_in_load_order() {
        let dir = tempfile::tempdir().unwrap();
        let app = dir.path().join("app/packages/frontend");
        fs::create_dir_all(app.join("dist-host/lyite-prelude")).unwrap();
        fs::write(app.join(TRANSLATOR), "").unwrap();
        fs::write(app.join(PRELUDE), "{}").unwrap();
        let env = |key: &str| match key { "THEMES_DIR" => Some("/x/themes".to_string()), "PLUGINS_DIR" => Some("/x/plugins".to_string()), _ => None };
        let translation = Translation::new(&app, &env, Default::default()).unwrap();
        let render = Render { request: json!({}), renderer: "native".into(), generation_token: "0123456789ab".into(), generation_signature: "s".into(), theme_slug: "shop".into(), plugins: Some(vec!["b".into(), "a".into()]), timeout_ms: 1, memory_mb: None };
        let work = dir.path().join("work");
        fs::create_dir(&work).unwrap();
        translation.write_build(&render, render.plugins.as_deref().unwrap(), &work).unwrap();
        let entry = fs::read_to_string(work.join("entry.ts")).unwrap();
        assert!(entry.contains("theme: () => import(\"/x/themes/shop/ui-ssr/entry.mjs\")"), "{entry}");
        assert!(entry.find("\"b\": { load").unwrap() < entry.find("\"a\": { load").unwrap(), "in the order the plan gives");
        assert!(entry.contains("provisions: null"), "measured by the probe, not written in");
        assert!(entry.contains("export function probe("));
        let build: serde_json::Value = serde_json::from_slice(&fs::read(work.join("build.json")).unwrap()).unwrap();
        let exports: Vec<&str> = build["entries"].as_array().unwrap().iter().filter_map(|e| e["export"].as_str()).collect();
        assert_eq!(exports, ["page", "probe", "boot", "document"]);
        assert_eq!(build["link"], json!(app.join(PRELUDE)));
        let alone = dir.path().join("alone");
        fs::create_dir(&alone).unwrap();
        translation.write_build(&Render::document_only(), &[], &alone).unwrap();
        assert!(!alone.join("entry.ts").exists());
        let build: serde_json::Value = serde_json::from_slice(&fs::read(alone.join("build.json")).unwrap()).unwrap();
        assert_eq!(build["entries"], json!([{ "file": "document.ts", "export": "document" }]), "the document alone: no theme, no plugins");
        assert!(Translation::new(&app, &|_| None, Default::default()).is_err(), "no bundle directories, nothing translated here");
    }
}
