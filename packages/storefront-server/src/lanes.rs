//! The order render hosts are started in: one after another for the platform's themes, as each needs the most memory while
//! it starts, and one after another for each site's own themes. Starting runs the theme's code, so a site's theme that
//! hangs is waited for by that site alone.

use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use tokio::sync::OwnedMutexGuard;

#[derive(Default)]
pub struct Lanes {
    /// By the site that owns the theme; the platform's own under the empty name.
    lanes: Mutex<HashMap<String, Arc<tokio::sync::Mutex<()>>>>,
    /// The generations being started or waiting for it, one entry for each.
    begun: Mutex<Vec<String>>,
}

/// A start under way; the next one in its lane begins when it is dropped.
pub struct Turn<'a> {
    _begun: Begun<'a>,
    _lane: OwnedMutexGuard<()>,
}

struct Begun<'a> {
    lanes: &'a Lanes,
    token: String,
}

impl Lanes {
    /// Waits for the starts before this one in the lane of `owner`.
    pub async fn turn(&self, owner: &str, token: &str) -> Turn<'_> {
        self.begun.lock().unwrap().push(token.to_string());
        let begun = Begun { lanes: self, token: token.to_string() };
        let lane = {
            let mut lanes = self.lanes.lock().unwrap();
            lanes.retain(|_, lane| Arc::strong_count(lane) > 1);
            lanes.entry(owner.to_string()).or_default().clone()
        };
        Turn { _begun: begun, _lane: lane.lock_owned().await }
    }

    /// Whether a host of the generation is being started, or is about to be.
    pub fn starting(&self, token: &str) -> bool {
        self.begun.lock().unwrap().iter().any(|begun| begun == token)
    }
}

impl Drop for Begun<'_> {
    fn drop(&mut self) {
        let mut begun = self.lanes.begun.lock().unwrap();
        if let Some(at) = begun.iter().position(|token| *token == self.token) {
            begun.swap_remove(at);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;

    #[tokio::test]
    async fn a_site_waits_for_its_own_starts_and_for_no_other_sites() {
        let lanes = Lanes::default();
        let soon = Duration::from_millis(50);
        let hanging = lanes.turn("one", "aaa").await;
        assert!(tokio::time::timeout(soon, lanes.turn("two", "bbb")).await.is_ok());
        assert!(tokio::time::timeout(soon, lanes.turn("", "ccc")).await.is_ok());
        assert!(tokio::time::timeout(soon, lanes.turn("one", "ddd")).await.is_err());
        assert!(lanes.starting("aaa"));
        assert!(!lanes.starting("ddd"), "it stopped waiting");
        drop(hanging);
        assert!(!lanes.starting("aaa"));
        assert!(tokio::time::timeout(soon, lanes.turn("one", "ddd")).await.is_ok());
        lanes.turn("two", "eee").await;
        assert!(lanes.lanes.lock().unwrap().len() <= 1, "lanes nobody is in are forgotten");
    }
}
