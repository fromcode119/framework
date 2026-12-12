//! A page as Markdown, for a client that asks for it with `Accept: text/markdown` (an AI agent reading the site): the
//! same document a browser gets, drawn the same way, with its markup, scripts and styles left out. Only the format
//! changes, never the content, and only when the site's plan says the site offers it (`markdownAlternate`).
//!
//! A browser never names `text/markdown`, so it always gets the page; a client that names both formats gets Markdown
//! only when it does not rank HTML higher.

use htmd::element_handler::{Element, HandlerResult, Handlers};
use htmd::HtmlToMarkdown;

pub const CONTENT_TYPE: &str = "text/markdown; charset=utf-8";

/// Tags whose content is no reading matter: code, styling, drawings, embedded frames and the page's own controls.
const SKIPPED: [&str; 14] = ["head", "script", "style", "noscript", "template", "svg", "iframe", "canvas", "link", "button", "input", "select", "textarea", "dialog"];

/// Tags that may be hidden from readers (`hidden`, `aria-hidden="true"`): a duplicate a design animates, a decoration.
const HIDEABLE: [&str; 16] = ["div", "span", "p", "a", "ul", "ol", "li", "section", "figure", "img", "i", "b", "em", "strong", "small", "aside"];

/// Whether this `Accept` header asks for Markdown before HTML: `text/markdown` named with a weight above zero and at
/// least the weight of `text/html` (or of `text/*` and `*/*` when HTML is not named).
pub fn wanted(accept: &str) -> bool {
    let markdown = weight(accept, "text/markdown");
    if markdown <= 0.0 {
        return false;
    }
    let html = weight(accept, "text/html");
    let html = if html >= 0.0 { html } else { weight(accept, "text/*").max(weight(accept, "*/*")) };
    markdown >= html
}

/// The weight (`q`) a media range is given in `accept`, -1 when it is not named.
fn weight(accept: &str, range: &str) -> f32 {
    for part in accept.split(',') {
        let mut fields = part.split(';').map(str::trim);
        if !fields.next().unwrap_or("").eq_ignore_ascii_case(range) {
            continue;
        }
        let q = fields.find_map(|field| field.strip_prefix("q=").or_else(|| field.strip_prefix("Q=")));
        return q.and_then(|q| q.trim().parse::<f32>().ok()).unwrap_or(1.0).clamp(0.0, 1.0);
    }
    -1.0
}

/// The document as Markdown: the page's title, description and address as front matter, then its body.
pub fn from_html(html: &str) -> String {
    // ASCII lowercasing keeps every byte where it was, so a place found in `lower` is the same place in `html`.
    let lower = html.to_ascii_lowercase();
    let mut front = Vec::new();
    if let Some(title) = head_title(html, &lower) {
        front.push(format!("title: {}", yaml_string(&title)));
    }
    if let Some(description) = meta_content(html, &lower, "description") {
        front.push(format!("description: {}", yaml_string(&description)));
    }
    if let Some(canonical) = canonical(html, &lower) {
        front.push(format!("url: {}", yaml_string(&canonical)));
    }
    let converter = HtmlToMarkdown::builder().skip_tags(SKIPPED.to_vec()).add_handler(HIDEABLE.to_vec(), unless_hidden).build();
    let body = converter.convert(html).unwrap_or_default();
    let body = collapse_blank_lines(&tidy_links(body.trim()));
    if front.is_empty() {
        return format!("{body}\n");
    }
    format!("---\n{}\n---\n\n{body}\n", front.join("\n"))
}

/// An element hidden from readers is left out; any other is converted as it would be.
fn unless_hidden(handlers: &dyn Handlers, element: &Element) -> Option<HandlerResult> {
    let node = element.node;
    let hidden = node.attr("hidden").is_some() || node.attr("aria-hidden").is_some_and(|value| value.trim().eq_ignore_ascii_case("true"));
    if hidden {
        return None;
    }
    handlers.fallback(element)
}

/// A link wrapped around a whole card keeps its line breaks as `&#10;`; as words they read as one line. Links that
/// follow one another with nothing between them (a menu) are set apart by a space.
fn tidy_links(text: &str) -> String {
    let mut fenced = false;
    text.lines()
        .map(|line| {
            // Code keeps its spacing as written.
            if line.trim_start().starts_with("```") {
                fenced = !fenced;
                return line.to_string();
            }
            if fenced {
                return line.to_string();
            }
            let line = line.replace("&#10;", " ").replace(")[", ") [");
            let indent = line.len() - line.trim_start().len();
            let words = line.split(' ').filter(|word| !word.is_empty()).collect::<Vec<_>>().join(" ");
            format!("{}{}", &line[..indent], words.replace("[ ", "[").replace(" ](", "]("))
        })
        .collect::<Vec<_>>()
        .join("\n")
}

/// The text of the document's `<title>`.
fn head_title(html: &str, lower: &str) -> Option<String> {
    let open = lower.find("<title")?;
    let start = open + lower[open..].find('>')? + 1;
    let end = start + lower[start..].find("</title")?;
    Some(decode_entities(html[start..end].trim())).filter(|value| !value.is_empty())
}

/// Every tag named `name` in the document (`<meta …>`, `<link …>`), as written.
fn tags<'a>(html: &'a str, lower: &'a str, name: &'a str) -> impl Iterator<Item = &'a str> + 'a {
    let opening = format!("<{name}");
    let mut from = 0;
    std::iter::from_fn(move || loop {
        let at = from + lower[from..].find(&opening)?;
        let after = at + opening.len();
        from = after;
        // `<metadata>` is not `<meta>`.
        if !lower[after..].starts_with(|c: char| c.is_ascii_whitespace() || c == '/' || c == '>') {
            continue;
        }
        let end = after + lower[after..].find('>').map(|i| i + 1).unwrap_or(lower.len() - after);
        return Some(&html[at..end]);
    })
}

/// The value of attribute `name` in one tag, quoted with either quote.
fn attribute(tag: &str, name: &str) -> Option<String> {
    let lower = tag.to_ascii_lowercase();
    let mut from = 0;
    while let Some(found) = lower[from..].find(name) {
        let at = from + found;
        from = at + name.len();
        let before = lower[..at].chars().next_back();
        if !before.is_some_and(|c| c.is_ascii_whitespace()) {
            continue;
        }
        let rest = lower[from..].trim_start();
        let Some(rest) = rest.strip_prefix('=') else { continue };
        let rest = rest.trim_start();
        let quote = rest.chars().next().filter(|c| *c == '"' || *c == '\'')?;
        let value_at = tag.len() - rest.len() + 1;
        let value_end = value_at + tag[value_at..].find(quote)?;
        return Some(tag[value_at..value_end].to_string());
    }
    None
}

fn meta_content(html: &str, lower: &str, name: &str) -> Option<String> {
    tags(html, lower, "meta")
        .find(|tag| attribute(tag, "name").is_some_and(|n| n.eq_ignore_ascii_case(name)))
        .and_then(|tag| attribute(tag, "content"))
        .map(|value| decode_entities(value.trim()))
        .filter(|value| !value.is_empty())
}

fn canonical(html: &str, lower: &str) -> Option<String> {
    tags(html, lower, "link")
        .find(|tag| attribute(tag, "rel").is_some_and(|rel| rel.eq_ignore_ascii_case("canonical")))
        .and_then(|tag| attribute(tag, "href"))
        .filter(|value| !value.trim().is_empty())
}

/// The entities a head value carries in practice; the body's are decoded by the converter.
fn decode_entities(value: &str) -> String {
    value.replace("&quot;", "\"").replace("&#x27;", "'").replace("&#39;", "'").replace("&lt;", "<").replace("&gt;", ">").replace("&amp;", "&")
}

fn yaml_string(value: &str) -> String {
    serde_json::to_string(value).unwrap_or_default()
}

/// No more than one empty line in a row: the page's empty wrappers leave runs of them behind.
fn collapse_blank_lines(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut blank = 0;
    for line in text.lines() {
        let line = line.trim_end();
        if line.is_empty() {
            blank += 1;
            if blank > 1 {
                continue;
            }
        } else {
            blank = 0;
        }
        out.push_str(line);
        out.push('\n');
    }
    out.trim_end().to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn markdown_is_chosen_only_when_asked_for_before_html() {
        assert!(wanted("text/markdown"));
        assert!(wanted("text/markdown, text/html;q=0.9, */*;q=0.8"));
        assert!(wanted("text/markdown, text/html"));
        assert!(!wanted("text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"));
        assert!(!wanted("text/html, text/markdown;q=0.5"));
        assert!(!wanted("text/markdown;q=0"));
        assert!(!wanted("*/*"));
        assert!(!wanted(""));
    }

    #[test]
    fn the_page_becomes_its_text_with_its_head_as_front_matter() {
        let html = r#"<!DOCTYPE html><html><head><title>Shop &amp; Co</title><meta name="description" content="Fresh &quot;bread&quot;"><link rel="canonical" href="https://example.test/p"><style>.a{}</style><script>var x=1</script></head><body><nav><a href="/">Home</a></nav><main><h1>Bread</h1><p>Baked <strong>daily</strong>.</p><svg><text>icon</text></svg></main><script>alert(1)</script></body></html>"#;
        let markdown = from_html(html);
        assert!(markdown.starts_with("---\ntitle: \"Shop & Co\"\ndescription: \"Fresh \\\"bread\\\"\"\nurl: \"https://example.test/p\"\n---\n\n"), "{markdown}");
        assert!(markdown.contains("[Home](/)"));
        assert!(markdown.contains("# Bread"));
        assert!(markdown.contains("Baked **daily**."));
        assert!(!markdown.contains("alert"));
        assert!(!markdown.contains("var x"));
        assert!(!markdown.contains("icon"));
        assert!(!markdown.contains(".a{}"));
    }

    #[test]
    fn hidden_duplicates_and_controls_are_left_out_and_card_links_read_as_one_line() {
        let html = r#"<body><a href="/contact"><span>Talk to us</span><span aria-hidden="true">Talk to us</span></a><button>Menu</button><nav><a href="/a">A</a><a href="/b">B</a></nav><a href="/card"><div><h3>Web</h3><p>Apps that run.</p></div></a></body>"#;
        let markdown = from_html(html);
        assert!(markdown.contains("[Talk to us](/contact)"), "{markdown}");
        assert!(!markdown.contains("Menu"));
        assert!(markdown.contains("[A](/a) [B](/b)"), "{markdown}");
        assert!(!markdown.contains("&#10;"), "{markdown}");
        assert!(markdown.contains("[Web Apps that run.](/card)") || markdown.contains("[### Web Apps that run.](/card)"), "{markdown}");
    }

    #[test]
    fn code_keeps_its_spacing() {
        let markdown = from_html("<body><pre><code>a  =  1\n  b</code></pre></body>");
        assert!(markdown.contains("a  =  1\n  b"), "{markdown}");
    }
}
