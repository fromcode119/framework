//! The header rules every storefront response carries: the same `config/header-rules.json`
//! the TypeScript servers read, compiled into the binary so there is one list.

use regex::Regex;
use serde::Deserialize;

#[derive(Deserialize)]
struct RawHeader {
    key: String,
    value: String,
}

#[derive(Deserialize)]
struct RawRule {
    include: String,
    exclude: Vec<String>,
    headers: Vec<RawHeader>,
}

struct Rule {
    include: Regex,
    exclude: Vec<Regex>,
    headers: Vec<(String, String)>,
}

#[derive(Default)]
pub struct HeaderRules {
    rules: Vec<Rule>,
}

impl HeaderRules {
    pub fn parse(json: &str) -> Result<HeaderRules, String> {
        let raw: Vec<RawRule> = serde_json::from_str(json).map_err(|e| format!("header rules: {e}"))?;
        let mut rules = Vec::new();
        for rule in raw {
            let include = Regex::new(&rule.include).map_err(|e| format!("header rule {}: {e}", rule.include))?;
            let exclude = rule
                .exclude
                .iter()
                .map(|p| Regex::new(p).map_err(|e| format!("header rule {p}: {e}")))
                .collect::<Result<Vec<_>, _>>()?;
            rules.push(Rule { include, exclude, headers: rule.headers.into_iter().map(|h| (h.key, h.value)).collect() });
        }
        Ok(HeaderRules { rules })
    }

    /// The headers for a path, later rules replacing earlier ones of the same name (case-insensitively).
    pub fn for_path(&self, path: &str) -> Vec<(String, String)> {
        let mut merged: Vec<(String, String)> = Vec::new();
        for rule in &self.rules {
            if !rule.include.is_match(path) || rule.exclude.iter().any(|p| p.is_match(path)) {
                continue;
            }
            for (key, value) in &rule.headers {
                match merged.iter_mut().find(|(k, _)| k.eq_ignore_ascii_case(key)) {
                    Some(slot) => *slot = (key.clone(), value.clone()),
                    None => merged.push((key.clone(), value.clone())),
                }
            }
        }
        merged
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rules() -> HeaderRules {
        HeaderRules::parse(include_str!("../../../config/header-rules.json")).unwrap()
    }

    fn value(headers: &[(String, String)], name: &str) -> Option<String> {
        headers.iter().find(|(k, _)| k.eq_ignore_ascii_case(name)).map(|(_, v)| v.clone())
    }

    #[test]
    fn a_page_is_never_framed_and_always_revalidates() {
        let headers = rules().for_path("/shop");
        assert_eq!(value(&headers, "x-frame-options").as_deref(), Some("SAMEORIGIN"));
        assert_eq!(value(&headers, "cache-control").as_deref(), Some("private, no-cache"));
    }

    #[test]
    fn the_runtime_bundle_is_immutable() {
        let headers = rules().for_path("/fc-runtime/runtime-abc.js");
        assert_eq!(value(&headers, "cache-control").as_deref(), Some("public, max-age=31536000, immutable"));
    }

    #[test]
    fn a_theme_asset_keeps_the_cache_policy_the_api_gives_it() {
        let headers = rules().for_path("/api/v1/themes/x/ui/font.woff2");
        assert_eq!(value(&headers, "cache-control"), None);
        assert_eq!(value(&headers, "x-content-type-options").as_deref(), Some("nosniff"));
    }
}
