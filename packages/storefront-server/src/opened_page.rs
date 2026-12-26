//! A page answered in two parts: its opening (`Openings`) as soon as the api says the page is certain (`Keyed::Opened`:
//! the address leads to a page this visitor may read, answered 200), then the page itself once it is planned and drawn.
//! Meanwhile the browser reads the site's stylesheets and fonts, which it otherwise began only when the page came.
//!
//! Only for a page drawn for one visitor, which no cache keeps: a page many share comes from the cache whole.

use crate::api_plan::{ApiOutcome, Opened};
use crate::compression::{Encoding, Parted};
use crate::last_drawn::LastDrawn;
use crate::native_page::{headed, with_rules, Format, Native, Visit};
use crate::openings;
use crate::rules::HeaderRules;
use crate::Body;
use bytes::Bytes;
use http_body_util::BodyExt;
use hyper::body::Frame;
use hyper::{Response, StatusCode};
use std::future::Future;
use std::pin::Pin;
use std::sync::Arc;
use std::task::{ready, Context, Poll};
use tokio::task::JoinHandle;

/// About how long a page's HTML is, for the compressor.
const PAGE_BYTES: usize = 128 << 10;

impl Native {
    /// What this visitor's page may begin with; None for a request that is answered whole (a HEAD, a visitor with no
    /// cookie, whose page a cache may keep, and an address no such page was drawn at yet).
    pub fn opening(&self, visit: &Visit<'_>) -> Option<String> {
        if visit.head || visit.fresh || !visit.headers.contains_key("cookie") {
            return None;
        }
        self.openings.get(&LastDrawn::name(visit.headers), visit.path_and_query)
    }

    /// The answer whose first part is `opening` and whose second is made meanwhile.
    pub fn opened(self: &Arc<Self>, opened: Opened, opening: &str, encoding: Encoding, visit: &Visit<'_>, rules: &HeaderRules) -> Response<Body> {
        let headers = opened.headers.clone();
        let mut parted = Parted::new(encoding, PAGE_BYTES);
        let first = Bytes::from(parted.first(opening.as_bytes()));
        let (native, sent, peer) = (self.clone(), visit.headers.clone(), visit.peer);
        let (path_and_query, path) = (visit.path_and_query.to_string(), visit.path.to_string());
        let rest = tokio::spawn(async move {
            let visit = Visit { path_and_query: &path_and_query, path: &path, headers: &sent, peer, head: false, fresh: false, refresh: false };
            Bytes::from(parted.rest(native.after_opening(opened, &visit).await.as_bytes()))
        });
        let body = TwoParts { first: Some(first), rest: Some(rest) }.boxed();
        with_rules(headed(StatusCode::OK, body, encoding, Format::Html, &headers, "bypass"), visit.path, rules)
    }

    /// What follows the opening: the page, or, when it turned out not to be one, where it went or that it is not there now.
    async fn after_opening(&self, opened: Opened, visit: &Visit<'_>) -> String {
        let reason = match self.api.rest(opened).await {
            Ok(ApiOutcome::Document(planned)) => match self.drawn(planned, true, visit).await {
                Ok(drawn) => return openings::after_opening(&drawn.html).to_string(),
                Err(error) => format!("the page could not be drawn: {error}"),
            },
            Ok(ApiOutcome::Answer(answer)) => match answer.headers.get("location").and_then(|v| v.to_str().ok()) {
                Some(target) => return openings::moved(target),
                None => format!("the api answered {} after opening the page", answer.status),
            },
            Ok(ApiOutcome::Declined) => "the api declined a page it had opened".into(),
            Err(error) => format!("the api did not plan this page: {error}"),
        };
        eprintln!("[storefront-server] {} was opened and not drawn: {reason}", visit.path);
        // Asked for again, it is answered whole, with its real status.
        self.openings.forget(&LastDrawn::name(visit.headers), visit.path_and_query);
        openings::UNAVAILABLE.to_string()
    }
}

/// A body of two parts, the second still being made when the first is sent.
struct TwoParts {
    first: Option<Bytes>,
    rest: Option<JoinHandle<Bytes>>,
}

impl hyper::body::Body for TwoParts {
    type Data = Bytes;
    type Error = Box<dyn std::error::Error + Send + Sync>;

    fn poll_frame(mut self: Pin<&mut Self>, context: &mut Context<'_>) -> Poll<Option<Result<Frame<Bytes>, Self::Error>>> {
        if let Some(first) = self.first.take() {
            return Poll::Ready(Some(Ok(Frame::data(first))));
        }
        let Some(rest) = self.rest.as_mut() else { return Poll::Ready(None) };
        let made = ready!(Pin::new(rest).poll(context));
        self.rest = None;
        Poll::Ready(Some(made.map(Frame::data).map_err(Into::into)))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn the_first_part_does_not_wait_for_the_second() {
        let (made, wait) = tokio::sync::oneshot::channel::<()>();
        let rest = tokio::spawn(async move {
            wait.await.unwrap();
            Bytes::from("rest")
        });
        let mut body = TwoParts { first: Some(Bytes::from("first ")), rest: Some(rest) };
        assert_eq!(body.frame().await.unwrap().unwrap().into_data().unwrap(), "first ");
        made.send(()).unwrap();
        assert_eq!(body.frame().await.unwrap().unwrap().into_data().unwrap(), "rest");
        assert!(body.frame().await.is_none());
    }
}
