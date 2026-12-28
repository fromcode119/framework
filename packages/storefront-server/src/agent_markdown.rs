//! A page as Markdown, for an AI agent reading the site: the same document a browser gets, drawn the same way, as its
//! text in sections — headings, paragraphs, lists, prices and links — with no markup, scripts, styles or pictures, and
//! without the menu and footer every page repeats. Who gets it is decided by the api (`DocumentFormat`), from the
//! site's settings: an agent the site lists, or a client that asks for `text/markdown`.

use htmd::element_handler::{Context, Element, HandlerResult, Handlers};
use htmd::node::Node;
use htmd::HtmlToMarkdown;

pub const CONTENT_TYPE: &str = "text/markdown; charset=utf-8";

/// Tags whose content is no reading matter: code, styling, pictures and drawings, embedded frames, the page's own
/// controls and forms (with their controls gone, a form leaves only the names of its fields), and the menu and footer
/// every page repeats.
const SKIPPED: [&str; 21] = [
    "head", "script", "style", "noscript", "template", "svg", "iframe", "canvas", "link", "input", "select", "textarea", "dialog",
    "form", "label",
    "img", "picture", "video", "audio", "nav", "footer",
];

/// Tags that may be hidden from readers (`hidden`, `aria-hidden="true"`): a duplicate a design animates, a decoration.
const HIDEABLE: [&str; 23] = ["div", "span", "p", "a", "ul", "ol", "li", "section", "figure", "i", "b", "em", "strong", "small", "aside", "h2", "h3", "h4", "h5", "h6", "header", "table", "code"];

/// Inline tags a design sets side by side with a gap instead of a space ("Works with" next to "macOS" in a row of
/// labels): in the text they are set apart by a space, as the eye sees them.
const SIDE_BY_SIDE: [&str; 8] = ["span", "a", "i", "b", "em", "strong", "small", "code"];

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
    // What the page states about itself as structured data: the facts an agent wants first.
    for (key, value) in crate::agent_facts::of(html, &lower) {
        front.push(format!("{key}: {}", yaml_string(&value)));
    }
    let converter = HtmlToMarkdown::builder().skip_tags(SKIPPED.to_vec()).add_handler(HIDEABLE.to_vec(), unless_hidden).add_handler(vec!["button"], disclosure_words).add_handler(vec!["div"], table_row).build();
    let body = converter.convert(&crate::agent_contacts::readable(html)).unwrap_or_default();
    let body = collapse_blank_lines(&without_empty_links(&tidy_links(body.trim())));
    if front.is_empty() {
        return format!("{body}\n");
    }
    format!("---\n{}\n---\n\n{body}\n", front.join("\n"))
}

/// An element hidden from readers is left out; any other is converted as it would be.
fn unless_hidden(handlers: &dyn Handlers, element: &Element) -> Option<HandlerResult> {
    let node = element.node;
    // `data-nosnippet` is how a page says a part is not to be quoted (a search engine leaves it out of its snippets): the
    // page's reassurances, counters and empty states, which tell a reader of the text nothing about the page.
    let hidden = node.attr("hidden").is_some()
        || node.attr("aria-hidden").is_some_and(|value| value.trim().eq_ignore_ascii_case("true"))
        || node.attr("data-nosnippet").is_some();
    // A link to a place on the same page ("skip to content") leads nowhere for a reader of the text.
    let in_page = element.tag == "a" && node.attr("href").is_some_and(|href| href.trim_start().starts_with('#'));
    if in_page {
        return None;
    }
    if hidden {
        return None;
    }
    let mut result = handlers.fallback(element)?;
    let next_is_element = node.next_sibling().is_some_and(|next| next.tag_name().is_some());
    if SIDE_BY_SIDE.contains(&element.tag) && next_is_element && !result.content.ends_with(char::is_whitespace) && !result.content.is_empty() {
        result.content.push(' ');
    }
    Some(result)
}

/// A button is a control and says nothing to a reader, except the one that opens a text (`aria-expanded`): its words are
/// that text's heading (a question over its answer), and without them the text stands alone. A button that opens a menu
/// (`aria-haspopup`) stays out.
fn disclosure_words(handlers: &dyn Handlers, element: &Element) -> Option<HandlerResult> {
    let node = element.node;
    if node.attr("aria-expanded").is_none() || node.attr("aria-haspopup").is_some() {
        return None;
    }
    unless_hidden(handlers, element)
}

/// A table drawn with plain boxes and named as one for a screen reader (`role="table"`, rows, cells) is written as the
/// table it is: without this its cells, set apart only by the design, run into one word.
fn table_row(handlers: &dyn Handlers, element: &Element) -> Option<HandlerResult> {
    let node = element.node;
    if !node.attr("role").is_some_and(|role| role.trim().eq_ignore_ascii_case("row")) {
        return unless_hidden(handlers, element);
    }
    let role = |cell: &Node| cell.attr("role").map(|role| role.trim().to_ascii_lowercase()).unwrap_or_default();
    let children = node.children();
    let cells: Vec<_> = children.iter().filter(|cell| matches!(role(cell).as_str(), "cell" | "gridcell" | "columnheader" | "rowheader")).collect();
    if cells.is_empty() {
        return unless_hidden(handlers, element);
    }
    let words = |cell: &Node| {
        let text = handlers.walk_children_content(cell, Context::INLINE);
        text.split_whitespace().collect::<Vec<_>>().join(" ").replace('|', "\\|")
    };
    let mut row = format!("| {} |\n", cells.iter().map(|cell| words(cell)).collect::<Vec<_>>().join(" | "));
    if cells.iter().any(|cell| role(cell) == "columnheader") {
        row = format!("\n\n{row}|{}\n", " --- |".repeat(cells.len()));
    }
    Some(row.into())
}

/// A link left with no words once its picture is gone (a logo linking home) says nothing to a reader.
fn without_empty_links(text: &str) -> String {
    // A link whose words were only spaces reads as `[ ](...)` once spaces are tidied.
    let text = text.replace("[ ](", "[](");
    let mut out = String::with_capacity(text.len());
    let mut rest = text.as_str();
    while let Some(at) = rest.find("[](") {
        out.push_str(&rest[..at]);
        match rest[at + 3..].find(')') {
            Some(end) => rest = &rest[at + 3 + end + 1..],
            None => {
                out.push_str(&rest[at..]);
                rest = "";
            }
        }
    }
    out.push_str(rest);
    out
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
        // A list item left with no words (a row of logos) is no item.
        if matches!(line.trim_start(), "*" | "-" | "+") {
            continue;
        }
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
    fn a_table_drawn_with_boxes_reads_as_a_table() {
        let html = r#"<body><h2>Compared</h2><div class="t" role="table"><div role="row"><span role="columnheader"></span><span role="columnheader">Ours</span><span role="columnheader">An agency</span></div><div role="row"><b role="rowheader">Ready in</b><span role="cell"><i aria-hidden="true"><svg></svg></i>72 hours</span><span role="cell">Weeks</span></div><div role="row"><b role="rowheader">Changes</b><span role="cell">Included</span><span role="cell">Billed</span></div></div><p>After.</p></body>"#;
        let markdown = from_html(html);
        assert!(markdown.contains("| | Ours | An agency |\n| --- | --- | --- |\n| Ready in | 72 hours | Weeks |\n| Changes | Included | Billed |\n\nAfter."), "{markdown}");
    }

    #[test]
    fn a_protected_contact_reads_the_right_way_round() {
        let html = r#"<body><p>Email: <span data-fc-c="a900c100cc00c500c500c600e900cc00d100c800c400d900c500cc008700dd00cc00da00dd"><bdo dir="rtl">tset.elpmaxe@olleh</bdo></span></p></body>"#;
        assert!(from_html(html).contains("Email: hello (at) example.test"), "{}", from_html(html));
    }

    #[test]
    fn the_page_becomes_its_text_with_its_head_as_front_matter() {
        let html = r#"<!DOCTYPE html><html><head><title>Shop &amp; Co</title><meta name="description" content="Fresh &quot;bread&quot;"><link rel="canonical" href="https://example.test/p"><style>.a{}</style><script>var x=1</script></head><body><nav><a href="/">Home</a></nav><main><h1>Bread</h1><p>Baked <strong>daily</strong>.</p><svg><text>icon</text></svg></main><script>alert(1)</script></body></html>"#;
        let markdown = from_html(html);
        assert!(markdown.starts_with("---\ntitle: \"Shop & Co\"\ndescription: \"Fresh \\\"bread\\\"\"\nurl: \"https://example.test/p\"\n---\n\n"), "{markdown}");
        assert!(!markdown.contains("Home"), "the menu every page repeats is left out: {markdown}");
        assert!(markdown.contains("# Bread"));
        assert!(markdown.contains("Baked **daily**."));
        assert!(!markdown.contains("alert"));
        assert!(!markdown.contains("var x"));
        assert!(!markdown.contains("icon"));
        assert!(!markdown.contains(".a{}"));
    }

    #[test]
    fn hidden_duplicates_and_controls_are_left_out_and_card_links_read_as_one_line() {
        let html = r#"<body><a href="/contact"><span>Talk to us</span><span aria-hidden="true">Talk to us</span></a><button>Menu</button><p><a href="/a">A</a><a href="/b">B</a></p><a href="/card"><div><h3>Web</h3><p>Apps that run.</p></div></a></body>"#;
        let markdown = from_html(html);
        assert!(markdown.contains("[Talk to us](/contact)"), "{markdown}");
        assert!(!markdown.contains("Menu"));
        assert!(markdown.contains("[A](/a) [B](/b)"), "{markdown}");
        assert!(!markdown.contains("&#10;"), "{markdown}");
        assert!(markdown.contains("[Web Apps that run.](/card)") || markdown.contains("[### Web Apps that run.](/card)"), "{markdown}");
    }

    #[test]
    fn pictures_menus_footers_and_in_page_links_are_left_out() {
        let html = r##"<body><a href="#content">Skip to content</a><header><a href="/"><img src="/logo.webp" alt="Logo"></a><nav><a href="/about">About</a></nav></header><main id="content"><h1>Box</h1><picture><img src="/box.webp" alt="A box"></picture><h2>Price: 63,00€</h2><p>Made in <a href="/about">our studio</a>.</p></main><footer><p>© Shop</p></footer></body>"##;
        let markdown = from_html(html);
        assert!(!markdown.contains("Skip to content"), "{markdown}");
        assert!(!markdown.contains(".webp"), "{markdown}");
        assert!(!markdown.contains("© Shop"), "{markdown}");
        assert!(markdown.contains("# Box"), "{markdown}");
        assert!(markdown.contains("## Price: 63,00€"), "{markdown}");
        assert!(markdown.contains("[our studio](/about)"), "{markdown}");
        assert!(!markdown.contains("[]("), "a logo link leaves nothing behind: {markdown}");
        let logos = from_html(r#"<body><ul><li><img src="/a.webp"></li><li><img src="/b.webp"></li></ul><p>After</p><a href="/"> <img src="/logo.webp"> </a></body>"#);
        assert!(!logos.lines().any(|line| line.trim() == "*" || line.trim() == "-"), "{logos}");
        assert!(!logos.contains("]("), "{logos}");
    }

    #[test]
    fn what_the_page_says_not_to_quote_is_left_out_and_its_facts_come_first() {
        let html = r#"<head><title>Box</title><script type="application/ld+json">{"@type":"Product","name":"Box","offers":{"price":"63.00","priceCurrency":"EUR","availability":"https://schema.org/InStock"}}</script></head><body><h1>Box</h1><div data-nosnippet><span>200+ orders</span></div><p>Crystals and a bracelet.</p><p data-nosnippet="">Secure payment</p></body>"#;
        let markdown = from_html(html);
        assert!(markdown.starts_with("---\ntitle: \"Box\"\ntype: \"Product\"\nname: \"Box\"\nprice: \"63.00 EUR\"\navailability: \"InStock\"\n---"), "{markdown}");
        assert!(markdown.contains("Crystals and a bracelet."), "{markdown}");
        assert!(!markdown.contains("200+ orders"), "{markdown}");
        assert!(!markdown.contains("Secure payment"), "{markdown}");
    }

    #[test]
    fn labels_set_side_by_side_read_as_words_and_forms_are_left_out() {
        let html = r#"<body><div><span>Works with</span><span><svg></svg>Claude Code</span><span>macOS</span></div><p><strong>One admin</strong><span>Orders and invoices</span></p><p>Hel<b>lo</b> world</p><form><label><span>Email</span><input name="email"/></label><button>Send</button></form><p><code data-nosnippet="">$ run</code>Plan</p></body>"#;
        let markdown = from_html(html);
        assert!(markdown.contains("Works with Claude Code macOS"), "{markdown}");
        assert!(markdown.contains("**One admin** Orders and invoices"), "{markdown}");
        assert!(markdown.contains("Hel**lo** world"), "{markdown}");
        assert!(!markdown.contains("Email"), "{markdown}");
        assert!(!markdown.contains("$ run"), "{markdown}");
    }

    #[test]
    fn a_question_that_opens_its_answer_keeps_its_words() {
        let html = r#"<body><button aria-expanded="false" aria-haspopup="menu">Menu</button><h3><button type="button" aria-expanded="false">Is there a contract?<i></i></button></h3><div><p>No. Cancel any month.</p></div><button>Send</button></body>"#;
        let text = from_html(html);
        assert!(text.contains("### Is there a contract?\n\nNo. Cancel any month."), "{text}");
        assert!(!text.contains("Menu") && !text.contains("Send"), "{text}");
    }

    #[test]
    fn code_keeps_its_spacing() {
        let markdown = from_html("<body><pre><code>a  =  1\n  b</code></pre></body>");
        assert!(markdown.contains("a  =  1\n  b"), "{markdown}");
    }
}
