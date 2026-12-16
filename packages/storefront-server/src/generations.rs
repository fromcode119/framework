//! Which generation each site's pages are drawn by, so a render host no site draws with any more can be stopped.
//!
//! A release of a theme or a plugin gives its sites a new generation, and a new host; the one of the generation before
//! it holds a whole program in memory and would never be asked again.

use std::collections::HashMap;
use std::time::{Duration, Instant};

#[derive(Default)]
pub struct Generations {
    /// The generation each site's last page was drawn by.
    sites: HashMap<String, String>,
    /// Generations some site has moved on from, and when the last one did.
    left: HashMap<String, Instant>,
}

impl Generations {
    /// A page of `site` is drawn by the generation `token`.
    pub fn draws(&mut self, site: &str, token: &str) {
        match self.sites.get_mut(site) {
            Some(before) if before == token => {}
            Some(before) => {
                self.left.insert(std::mem::replace(before, token.to_string()), Instant::now());
            }
            None => {
                self.sites.insert(site.to_string(), token.to_string());
            }
        }
        self.left.remove(token);
    }

    /// Whether every site that was drawn by `token` has since been drawn by another generation.
    pub fn superseded(&self, token: &str) -> bool {
        self.left.contains_key(token) && !self.sites.values().any(|current| current == token)
    }

    /// The generations superseded for `time` or longer, each told once.
    pub fn take_superseded_for(&mut self, time: Duration) -> Vec<String> {
        let old: Vec<String> = self.left.iter().filter(|(token, at)| at.elapsed() >= time && self.superseded(token)).map(|(token, _)| token.clone()).collect();
        for token in &old {
            self.left.remove(token);
        }
        old
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_generation_is_superseded_once_no_site_is_drawn_by_it() {
        let mut generations = Generations::default();
        generations.draws("one", "aaa");
        generations.draws("two", "aaa");
        assert!(!generations.superseded("aaa"));
        generations.draws("one", "bbb");
        assert!(!generations.superseded("aaa"), "the other site is still drawn by it");
        generations.draws("two", "ccc");
        assert!(generations.superseded("aaa"));
        assert!(!generations.superseded("bbb"));
        assert!(!generations.superseded("ccc"));
    }

    #[test]
    fn a_generation_a_site_returns_to_is_current_again() {
        let mut generations = Generations::default();
        generations.draws("one", "aaa");
        generations.draws("one", "bbb");
        generations.draws("one", "aaa");
        assert!(!generations.superseded("aaa"));
        assert!(generations.superseded("bbb"));
    }

    #[test]
    fn a_generation_superseded_long_enough_is_told_once() {
        let mut generations = Generations::default();
        generations.draws("one", "aaa");
        generations.draws("two", "aaa");
        generations.draws("one", "bbb");
        assert!(generations.take_superseded_for(Duration::ZERO).is_empty(), "the other site is still drawn by it");
        generations.draws("two", "bbb");
        assert!(generations.take_superseded_for(Duration::from_secs(60)).is_empty());
        assert_eq!(generations.take_superseded_for(Duration::ZERO), ["aaa"]);
        assert!(generations.take_superseded_for(Duration::ZERO).is_empty());
    }

    #[test]
    fn a_generation_no_site_was_drawn_by_is_left_alone() {
        assert!(!Generations::default().superseded("000000000000"));
    }
}
