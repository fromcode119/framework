//! This build's document assets — the runtime script, the layout's inline CSS, the inline boot scripts and the preview
//! banner's CSS — as the build wrote them beside the direct server bundle (`dist-direct/document-assets.json`,
//! `DirectDocumentAssets`). A plan made where this build is not (the api) cannot know them; the front lays them over
//! every plan it draws, so the document is the one this build would draw whichever process planned it.

use serde_json::{Map, Value};
use std::path::Path;

pub const FILE: &str = "dist-direct/document-assets.json";

#[derive(Debug, Clone, PartialEq)]
pub struct DocumentAssets(Map<String, Value>);

impl DocumentAssets {
    #[cfg(test)]
    pub fn none() -> DocumentAssets {
        DocumentAssets(Map::new())
    }

    /// The build's assets under the storefront directory `app`. Err when the file is absent or is not a complete set:
    /// the front then draws only plans that carry the assets themselves.
    pub fn load(app: &Path) -> Result<DocumentAssets, String> {
        let file = app.join(FILE);
        let bytes = std::fs::read(&file).map_err(|e| format!("{}: {e}", file.display()))?;
        DocumentAssets::parse(&bytes).map_err(|e| format!("{}: {e}", file.display()))
    }

    fn parse(bytes: &[u8]) -> Result<DocumentAssets, String> {
        let Value::Object(map) = serde_json::from_slice::<Value>(bytes).map_err(|e| e.to_string())? else { return Err("not an object".into()) };
        for key in ["runtimeScriptPath", "layoutInlineCss", "bannerCss"] {
            if !map.get(key).is_some_and(Value::is_string) {
                return Err(format!("{key} is not text"));
            }
        }
        let scripts = map.get("inlineScripts").and_then(Value::as_object).ok_or("inlineScripts is not an object")?;
        for key in ["colorScheme", "session", "earlyInteraction", "runtimeBoot"] {
            if !scripts.get(key).is_some_and(Value::is_string) {
                return Err(format!("inlineScripts.{key} is not text"));
            }
        }
        Ok(DocumentAssets(map))
    }

    /// The plan with this build's assets in place of whatever it carried. A plan that is not an object is left alone.
    pub fn overlay(&self, plan: &mut Value) {
        if let Value::Object(fields) = plan {
            for (key, value) in &self.0 {
                fields.insert(key.clone(), value.clone());
            }
        }
    }

    /// This build's runtime script (`/fc-runtime/runtime-<hash>.js`).
    pub fn runtime_script(&self) -> String {
        self.0.get("runtimeScriptPath").and_then(Value::as_str).unwrap_or("").to_string()
    }

    /// Whether a plan carries the assets itself (a plan made by this build's own direct server does).
    pub fn carried_by(plan: &Value) -> bool {
        plan.get("runtimeScriptPath").is_some_and(Value::is_string) && plan.get("inlineScripts").is_some_and(Value::is_object)
    }
}

#[cfg(test)]
mod tests {
    use super::DocumentAssets;
    use serde_json::json;

    const BUILT: &str = r#"{"runtimeScriptPath":"/fc-runtime/runtime-a.js","layoutInlineCss":"body{}","inlineScripts":{"colorScheme":"c","session":"s","earlyInteraction":"e","runtimeBoot":"r"},"bannerCss":"b"}"#;

    #[test]
    fn the_build_assets_replace_what_a_plan_carried_and_add_what_it_lacked() {
        let assets = DocumentAssets::parse(BUILT.as_bytes()).unwrap();
        let mut plan = json!({"status": 200, "runtimeScriptPath": "/stale.js"});
        assert!(DocumentAssets::carried_by(&json!({"runtimeScriptPath": "/x.js", "inlineScripts": {}})));
        assert!(!DocumentAssets::carried_by(&plan));
        assets.overlay(&mut plan);
        assert_eq!(plan["status"], 200);
        assert_eq!(plan["runtimeScriptPath"], "/fc-runtime/runtime-a.js");
        assert_eq!(plan["inlineScripts"]["runtimeBoot"], "r");
        assert!(DocumentAssets::carried_by(&plan));
    }

    #[test]
    fn an_incomplete_file_is_no_assets() {
        assert!(DocumentAssets::parse(b"[]").is_err());
        assert!(DocumentAssets::parse(br#"{"runtimeScriptPath":"/a.js","layoutInlineCss":"","bannerCss":""}"#).is_err());
        assert!(DocumentAssets::parse(br#"{"runtimeScriptPath":"/a.js","layoutInlineCss":"","bannerCss":"","inlineScripts":{"colorScheme":""}}"#).is_err());
        assert!(DocumentAssets::load(std::path::Path::new("/nonexistent")).is_err());
    }
}
