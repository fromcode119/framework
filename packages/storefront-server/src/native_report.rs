//! What the native renderer did for each site, kept in this process's memory and nowhere else, as
//! `ProgramNativeReport` keeps it in a Node storefront: which renderer the site asked for, how many of its pages the
//! native renderer drew and how many another renderer drew instead, how its pages compared when the site is set to
//! compare, and why a generation's program could not be translated. The console reads it through
//! `/internal/native-status` (`IProgramNativeSiteReport`), so it covers the time since this process started.

use serde_json::{json, Map, Value};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

/// How a site's page compared, in compare mode (`IProgramNativeChecks`).
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Check {
    Identical,
    Different,
    /// The native renderer drew no page: its program was not ready, or the render failed.
    NotRendered,
    Failed,
}

#[derive(Debug, Clone, Default)]
struct Checks {
    identical: u64,
    different: u64,
    not_rendered: u64,
    failed: u64,
}

#[derive(Debug, Clone)]
struct Record {
    mode: String,
    available: bool,
    token: String,
    signature: String,
    since: u64,
    last_page_at: u64,
    native: u64,
    node: u64,
    checks: Checks,
    last_different: Option<Value>,
}

#[derive(Default)]
pub struct NativeReport {
    sites: Mutex<HashMap<String, Record>>,
    failures: Mutex<HashMap<String, String>>,
    /// Where the programs are, each under its generation's token, its problem list beside it.
    programs: Option<PathBuf>,
}

pub fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

impl NativeReport {
    pub fn new(programs: Option<PathBuf>) -> NativeReport {
        NativeReport { programs, ..Default::default() }
    }

    /// A page of `site` is being drawn with this renderer setting and this generation. A new generation (another theme
    /// or plugin version) is another program: its counts start again.
    pub fn page(&self, site: &str, mode: &str, available: bool, token: &str, signature: &str) {
        let now = now_ms();
        let mut sites = self.sites.lock().unwrap();
        let fresh = || Record { mode: String::new(), available: false, token: token.to_string(), signature: signature.to_string(), since: now, last_page_at: now, native: 0, node: 0, checks: Checks::default(), last_different: None };
        let record = sites.entry(site.to_string()).or_insert_with(fresh);
        if record.token != token {
            *record = fresh();
        }
        record.mode = mode.to_string();
        record.available = available;
        record.last_page_at = now;
    }

    /// In native mode: whether the native renderer drew the page, or another renderer did instead.
    pub fn served(&self, site: &str, natively: bool) {
        if let Some(record) = self.sites.lock().unwrap().get_mut(site) {
            if natively { record.native += 1 } else { record.node += 1 }
        }
    }

    /// In compare mode: how the native page compared; `place` says where a different one differed.
    pub fn checked(&self, site: &str, outcome: Check, path: &str, place: &str) {
        if let Some(record) = self.sites.lock().unwrap().get_mut(site) {
            match outcome {
                Check::Identical => record.checks.identical += 1,
                Check::Different => {
                    record.checks.different += 1;
                    record.last_different = Some(json!({"path": path, "where": place, "at": iso(now_ms())}));
                }
                Check::NotRendered => record.checks.not_rendered += 1,
                Check::Failed => record.checks.failed += 1,
            }
        }
    }

    pub fn translation_failed(&self, token: &str, reason: &str) {
        self.failures.lock().unwrap().insert(token.to_string(), reason.to_string());
    }

    pub fn translation_succeeded(&self, token: &str) {
        self.failures.lock().unwrap().remove(token);
    }

    /// What lyite.js cannot run in the generation's program; None until it has been translated.
    fn problems(&self, token: &str) -> Option<Vec<String>> {
        let file = self.programs.as_ref()?.join(token).join("problems.json");
        serde_json::from_slice(&std::fs::read(file).ok()?).ok()
    }

    /// The site's report (`IProgramNativeSiteReport`); null when this process has drawn no page of it.
    pub fn for_site(&self, site: &str) -> Value {
        let Some(record) = self.sites.lock().unwrap().get(site).cloned() else { return Value::Null };
        let problems = self.problems(&record.token);
        let failure = if problems.is_some() { None } else { self.failures.lock().unwrap().get(&record.token).cloned() };
        let mut report = Map::new();
        report.insert("mode".into(), json!(record.mode));
        report.insert("available".into(), json!(record.available));
        report.insert("signature".into(), json!(record.signature));
        report.insert("since".into(), json!(iso(record.since)));
        report.insert("lastPageAt".into(), json!(iso(record.last_page_at)));
        report.insert("problems".into(), json!(problems));
        report.insert("translationFailure".into(), json!(failure));
        report.insert("served".into(), json!({"native": record.native, "node": record.node}));
        report.insert("checks".into(), json!({"identical": record.checks.identical, "different": record.checks.different, "notRendered": record.checks.not_rendered, "failed": record.checks.failed}));
        report.insert("lastDifferent".into(), record.last_different.unwrap_or(Value::Null));
        Value::Object(report)
    }
}

/// `ms` since the epoch as JavaScript's `toISOString` writes it: `2026-12-10T08:30:00.000Z`.
pub fn iso(ms: u64) -> String {
    let (days, rest) = ((ms / 86_400_000) as i64, ms % 86_400_000);
    // Civil date from days since 1970-01-01 (Howard Hinnant's algorithm).
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = yoe + era * 400 + if month <= 2 { 1 } else { 0 };
    format!("{year:04}-{month:02}-{day:02}T{:02}:{:02}:{:02}.{:03}Z", rest / 3_600_000, rest / 60_000 % 60, rest / 1000 % 60, rest % 1000)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn times_are_written_as_javascript_writes_them() {
        assert_eq!(iso(0), "1970-01-01T00:00:00.000Z");
        assert_eq!(iso(1_765_355_400_123), "2025-12-10T08:30:00.123Z");
        assert_eq!(iso(951_782_400_000), "2000-02-29T00:00:00.000Z");
    }

    #[test]
    fn a_site_is_counted_for_its_current_generation_and_reported_as_the_console_reads_it() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::create_dir(dir.path().join("0123456789ab")).unwrap();
        std::fs::write(dir.path().join("0123456789ab/problems.json"), "[\"a.ts:1 x\"]").unwrap();
        let report = NativeReport::new(Some(dir.path().to_path_buf()));
        assert_eq!(report.for_site("s1"), Value::Null, "no page drawn, no record");
        report.served("s1", true);
        assert_eq!(report.for_site("s1"), Value::Null, "counted only for a site with a page");
        report.page("s1", "native", true, "0123456789ab", "theme:t@1");
        report.served("s1", true);
        report.served("s1", false);
        report.checked("s1", Check::Different, "/a", "body");
        let site = report.for_site("s1");
        let keys: Vec<&String> = site.as_object().unwrap().keys().collect();
        assert_eq!(keys, ["mode", "available", "signature", "since", "lastPageAt", "problems", "translationFailure", "served", "checks", "lastDifferent"]);
        assert_eq!(site["served"], json!({"native": 1, "node": 1}));
        assert_eq!(site["problems"], json!(["a.ts:1 x"]));
        assert_eq!(site["translationFailure"], Value::Null, "a translated program has no failure");
        assert_eq!(site["checks"]["different"], json!(1));
        assert_eq!(site["lastDifferent"]["path"], json!("/a"));
        report.page("s1", "native", true, "ba9876543210", "theme:t@2");
        report.translation_failed("ba9876543210", "exit 1: no");
        let site = report.for_site("s1");
        assert_eq!(site["served"], json!({"native": 0, "node": 0}), "a new generation starts again");
        assert_eq!(site["problems"], Value::Null);
        assert_eq!(site["translationFailure"], json!("exit 1: no"));
    }
}
