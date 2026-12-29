//! Where a generation's theme is on disk (`ThemeLocation` in Node): among the platform's, `<themes>/<slug>`, or a site's
//! own, `<themes>/tenants/<site>/<slug>`. The plan says whose it is; a site's own is looked for under that site only.
//!
//! The directory of the sites' own themes is closed to every process but the app, so a guest that reads such a theme is
//! given a copy of the parts it reads, in a directory only it can enter.

use crate::plan::Render;
use std::fs;
use std::os::unix::fs::{OpenOptionsExt, PermissionsExt};
use std::path::{Path, PathBuf};

const TENANTS: &str = "tenants";
/// The server bundle and what it imports at runtime (`ThemeSsrBundles.THEME_PARTS`).
const PARTS: [&str; 2] = ["ui-ssr", "node_modules"];

pub fn dir(themes: &Path, render: &Render) -> PathBuf {
    if render.theme_owner.is_empty() {
        themes.join(&render.theme_slug)
    } else {
        themes.join(TENANTS).join(&render.theme_owner).join(&render.theme_slug)
    }
}

/// A site's id as it names a directory (`ProjectPaths`).
pub fn is_owner(id: &str) -> bool {
    !id.is_empty() && id.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_'))
}

/// Puts what a guest reads of a site's own theme at `<into>/<slug>`: fresh files, links left out. Refused while the
/// sites' themes are open to other processes: this theme's server code would read another site's.
pub fn copy(themes: &Path, render: &Render, into: &Path) -> Result<(), String> {
    let sites = themes.join(TENANTS);
    let mode = fs::metadata(&sites).map_err(|e| format!("{}: {e}", sites.display()))?.permissions().mode();
    if mode & 0o077 != 0 {
        return Err(format!("the site's own theme \"{}\" is not drawn on the server: {} is readable by other processes", render.theme_slug, sites.display()));
    }
    let (from, to) = (dir(themes, render), into.join(&render.theme_slug));
    make_dir(&to)?;
    for part in PARTS {
        if fs::symlink_metadata(from.join(part)).is_ok_and(|m| m.is_dir()) {
            copy_tree(&from.join(part), &to.join(part))?;
        }
    }
    Ok(())
}

/// Node finds the libraries the platform provides (React, the SDK) in a `node_modules` above the theme. A copy has none
/// above it, so the platform's is linked there.
pub fn share_libraries(app: &Path, into: &Path) -> Result<(), String> {
    let root = app.ancestors().nth(2).ok_or("the app is not inside the platform")?;
    std::os::unix::fs::symlink(root.join("node_modules"), into.join("node_modules")).map_err(|e| format!("{}: {e}", into.display()))
}

fn make_dir(dir: &Path) -> Result<(), String> {
    fs::create_dir(dir).and_then(|_| fs::set_permissions(dir, fs::Permissions::from_mode(0o755))).map_err(|e| format!("{}: {e}", dir.display()))
}

fn copy_tree(from: &Path, to: &Path) -> Result<(), String> {
    make_dir(to)?;
    for entry in fs::read_dir(from).map_err(|e| format!("{}: {e}", from.display()))? {
        let entry = entry.map_err(|e| e.to_string())?;
        let (source, target) = (entry.path(), to.join(entry.file_name()));
        let kind = entry.file_type().map_err(|e| e.to_string())?;
        if kind.is_dir() {
            copy_tree(&source, &target)?;
        } else if kind.is_file() {
            let failed = |e: std::io::Error| format!("{}: {e}", target.display());
            let mut file = fs::OpenOptions::new().write(true).create_new(true).mode(0o644).custom_flags(libc::O_NOFOLLOW).open(&target).map_err(failed)?;
            let mut source = fs::OpenOptions::new().read(true).custom_flags(libc::O_NOFOLLOW).open(&source).map_err(failed)?;
            std::io::copy(&mut source, &mut file).map_err(failed)?;
            file.set_permissions(fs::Permissions::from_mode(0o644)).map_err(failed)?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_sites_own_theme_is_under_that_site_and_its_guest_gets_only_what_it_reads() {
        let root = tempfile::tempdir().unwrap();
        let render = Render { theme_slug: "mine".into(), theme_owner: "site-1".into(), ..Render::document_only() };
        let theme = dir(root.path(), &render);
        assert_eq!(theme, root.path().join("tenants/site-1/mine"));
        assert_eq!(dir(root.path(), &Render { theme_owner: String::new(), ..render.clone() }), root.path().join("mine"));
        fs::create_dir_all(theme.join("ui-ssr")).unwrap();
        fs::create_dir_all(theme.join("ui")).unwrap();
        fs::write(theme.join("ui-ssr/entry.mjs"), "1").unwrap();
        fs::write(theme.join("ui/bundle.js"), "2").unwrap();
        std::os::unix::fs::symlink("/etc/passwd", theme.join("ui-ssr/link")).unwrap();
        let into = tempfile::tempdir().unwrap();
        let mode = |mode| fs::set_permissions(root.path().join(TENANTS), fs::Permissions::from_mode(mode)).unwrap();
        mode(0o755);
        assert!(copy(root.path(), &render, into.path()).unwrap_err().contains("readable by other processes"));
        mode(0o700);
        copy(root.path(), &render, into.path()).unwrap();
        assert_eq!(fs::read_to_string(into.path().join("mine/ui-ssr/entry.mjs")).unwrap(), "1");
        assert!(!into.path().join("mine/ui").exists() && fs::symlink_metadata(into.path().join("mine/ui-ssr/link")).is_err());
        share_libraries(Path::new("/app/packages/frontend"), into.path()).unwrap();
        assert_eq!(fs::read_link(into.path().join("node_modules")).unwrap(), Path::new("/app/node_modules"));
        assert!(is_owner("a-B_1") && !is_owner("") && !is_owner("..") && !is_owner("a/b"));
    }
}
