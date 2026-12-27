//! Visitors who ask for one address after another that is not there: programs that look for files left behind on a server
//! ask for tens of them a second, and each not-found page takes as long to make as any other. Such an address on the
//! network gets the pages that have to be made for it one at a time, so everybody else's are not kept waiting. A page kept
//! ready is answered at once, to it as to anyone.

use crate::native_page::Visit;
use std::collections::HashMap;
use std::net::IpAddr;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tokio::sync::OwnedMutexGuard;

/// How many missing pages within `WINDOW` make their visitor wait for each page.
const MANY: u32 = 8;
const WINDOW: Duration = Duration::from_secs(60);
/// How many addresses are remembered; past this the ones whose window has passed go, and all of them when none has.
const ADDRESSES: usize = 2048;

struct Asked {
    since: Instant,
    missing: u32,
    turn: Arc<tokio::sync::Mutex<()>>,
}

#[derive(Default)]
pub struct MissingPages {
    asked: Mutex<HashMap<IpAddr, Asked>>,
}

impl MissingPages {
    /// This visitor was answered that the page is not there.
    pub fn missed(&self, visit: &Visit<'_>) {
        if let Some(address) = address_of(visit) {
            self.count(address, Instant::now());
        }
    }

    fn count(&self, address: IpAddr, now: Instant) {
        let mut asked = self.asked.lock().unwrap();
        if asked.len() >= ADDRESSES && !asked.contains_key(&address) {
            asked.retain(|_, of| now.duration_since(of.since) < WINDOW);
            if asked.len() >= ADDRESSES {
                asked.clear();
            }
        }
        let of = asked.entry(address).or_insert_with(|| Asked { since: now, missing: 0, turn: Arc::default() });
        if now.duration_since(of.since) >= WINDOW {
            (of.since, of.missing) = (now, 0);
        }
        of.missing += 1;
    }

    fn turn_of(&self, address: IpAddr, now: Instant) -> Option<Arc<tokio::sync::Mutex<()>>> {
        self.asked.lock().unwrap().get(&address).filter(|of| of.missing >= MANY && now.duration_since(of.since) < WINDOW).map(|of| of.turn.clone())
    }

    /// Waited for before a page is made for this visitor and held until it is; at once for anyone else.
    pub async fn turn(&self, visit: &Visit<'_>) -> Option<OwnedMutexGuard<()>> {
        let turn = self.turn_of(address_of(visit)?, Instant::now())?;
        Some(turn.lock_owned().await)
    }
}

/// The visitor's address as the api resolves it: the last one of the proxy chain that is not on a private network. What
/// stands before it is the visitor's own word.
fn address_of(visit: &Visit<'_>) -> Option<IpAddr> {
    let chain: Vec<&str> = visit.headers.get_all("x-forwarded-for").iter().filter_map(|v| v.to_str().ok()).flat_map(|v| v.split(',')).collect();
    let named = chain.iter().rev().map_while(|address| address.trim().parse::<IpAddr>().ok()).map(|address| address.to_canonical());
    visit.peer.map(|peer| peer.to_canonical()).into_iter().chain(named).find(|address| !is_private(address))
}

fn is_private(address: &IpAddr) -> bool {
    match address {
        IpAddr::V4(v4) => v4.is_private() || v4.is_loopback() || v4.is_link_local(),
        IpAddr::V6(v6) => v6.is_loopback() || (v6.segments()[0] & 0xfe00) == 0xfc00 || (v6.segments()[0] & 0xffc0) == 0xfe80,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use hyper::header::HeaderMap;

    fn address(chain: &str, peer: &str) -> Option<String> {
        let mut headers = HeaderMap::new();
        headers.insert("x-forwarded-for", chain.parse().unwrap());
        address_of(&Visit { path_and_query: "/", path: "/", headers: &headers, peer: peer.parse().ok(), head: false, fresh: false, refresh: false }).map(|a| a.to_string())
    }

    #[test]
    fn the_address_is_the_one_a_proxy_of_ours_wrote() {
        assert_eq!(address("9.9.9.9, 5.6.7.8, 172.18.0.4", "172.18.0.5").as_deref(), Some("5.6.7.8"));
        assert_eq!(address("5.6.7.8, nonsense, 10.0.0.1", "10.0.0.2"), None, "nothing past what does not read is believed");
        assert_eq!(address("5.6.7.8", "8.8.4.4").as_deref(), Some("8.8.4.4"));
        assert_eq!(address("10.0.0.7", "127.0.0.1"), None);
    }

    #[tokio::test]
    async fn only_who_asks_for_many_missing_pages_waits() {
        let (missing, now) = (MissingPages::default(), Instant::now());
        let (robot, person): (IpAddr, IpAddr) = ("5.6.7.8".parse().unwrap(), "5.6.7.9".parse().unwrap());
        missing.count(person, now);
        for _ in 0..MANY {
            assert!(missing.turn_of(robot, now).is_none());
            missing.count(robot, now);
        }
        assert!(missing.turn_of(person, now).is_none());
        let turn = missing.turn_of(robot, now).unwrap();
        let held = turn.clone().lock_owned().await;
        assert!(missing.turn_of(robot, now).unwrap().try_lock().is_err(), "its next page waits for this one");
        drop(held);
        assert!(turn.try_lock().is_ok());
        assert!(missing.turn_of(robot, now + WINDOW).is_none(), "forgotten after a while");
        missing.count(robot, now + WINDOW);
        assert!(missing.turn_of(robot, now + WINDOW).is_none());
    }
}
