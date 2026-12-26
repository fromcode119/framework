//! The part of an inlined stylesheet the page can use, in place of all of it. A theme's sheet is written for every page
//! of a site, so a page that carries it whole makes a first visit wait for rules of other pages before it can show
//! anything. The page keeps the rules its markup can match; the file itself is loaded beside the first paint, in the
//! same place in the document, so the cascade is the one the whole sheet gives and what appears later finds its rules.
//!
//! A sheet asks for this by naming its files (`data-fc-sheets`, `DocumentHeadView`), one for each part `SHEET_END`
//! separates. A rule is left out only when every selector of it asks for a class or an id the page mentions nowhere,
//! its scripts and data included: a class a script adds as the page opens is a class the page mentions. A sheet that
//! does not read as CSS is carried whole.

use std::collections::HashSet;

const SHEETS: &str = " data-fc-sheets=\"";
/// Written between the sheets of one style element (`ThemeHeadLoader.SHEET_END`).
const SHEET_END: &str = "/*fc-sheet*/";

/// The page with each such sheet cut to what the page can use.
pub fn trimmed(html: &str) -> String {
    let Some(head) = html.find("<body") else { return html.to_string() };
    if !html[..head].contains(SHEETS) {
        return html.to_string();
    }
    let page = Mentions::of(html);
    let mut out = String::with_capacity(html.len());
    let mut at = 0;
    while let Some(attribute) = html[at..head].find(SHEETS).map(|i| at + i) {
        let Some(sheet) = Sheet::at(html, at, attribute) else { break };
        out.push_str(&html[at..sheet.start]);
        sheet.write(&page, &mut out);
        at = sheet.end;
    }
    out.push_str(&html[at..]);
    out
}

/// A style element that names its files.
struct Sheet<'a> {
    start: usize,
    end: usize,
    /// Its opening tag without the names.
    tag: String,
    files: Vec<&'a str>,
    css: &'a str,
}

impl<'a> Sheet<'a> {
    fn at(html: &'a str, from: usize, attribute: usize) -> Option<Sheet<'a>> {
        let start = from + html[from..attribute].rfind("<style")?;
        let value = attribute + SHEETS.len();
        let quote = value + html[value..].find('"')?;
        let open = quote + html[quote..].find('>')? + 1;
        let close = open + html[open..].find("</style>")?;
        let tag = format!("{}{}", &html[start..attribute], &html[quote + 1..open]);
        Some(Sheet { start, end: close + "</style>".len(), tag, files: html[value..quote].split(' ').collect(), css: &html[open..close] })
    }

    fn write(&self, page: &Mentions, out: &mut String) {
        let parts: Vec<&str> = self.css.split(SHEET_END).collect();
        // Names and sheets that do not match say nothing about which file a rule is in.
        if parts.len() != self.files.len() {
            out.push_str(&format!("{}{}</style>", self.tag, self.css));
            return;
        }
        for (css, file) in parts.iter().zip(&self.files) {
            match used(css, page) {
                Some(used) => out.push_str(&format!(
                    "{}{used}</style><link rel=\"stylesheet\" href=\"{file}\" media=\"print\" onload=\"this.onload=null;this.media='all'\"/><noscript><link rel=\"stylesheet\" href=\"{file}\"/></noscript>",
                    self.tag
                )),
                None => out.push_str(&format!("{}{css}</style>", self.tag)),
            }
        }
    }
}

/// Every word the page has outside its stylesheets: class names as its markup writes them, and names in its scripts.
struct Mentions<'a>(HashSet<&'a str>);

impl<'a> Mentions<'a> {
    fn of(html: &'a str) -> Mentions<'a> {
        let mut words = HashSet::new();
        let mut rest = html;
        while let Some(style) = rest.find("<style") {
            Mentions::add(&rest[..style], &mut words);
            rest = rest[style..].find("</style>").map_or("", |end| &rest[style + end..]);
        }
        Mentions::add(rest, &mut words);
        Mentions(words)
    }

    fn add(text: &'a str, words: &mut HashSet<&'a str>) {
        words.extend(text.split(|c: char| c.is_ascii() && !is_name(c)));
        // A class with a sign in it (`md:flex`, `w-1/2`) is one word only between spaces and quotes.
        words.extend(text.split(|c: char| c.is_ascii_whitespace() || matches!(c, '"' | '\'' | '\\' | '`')).filter(|word| word.len() < 80));
    }

    fn has(&self, name: &str) -> bool {
        self.0.contains(name)
    }
}

fn is_name(c: char) -> bool {
    c.is_ascii_alphanumeric() || c == '-' || c == '_' || !c.is_ascii()
}

/// The rules the page can use; None when that is all of them, or when the text does not read as CSS.
fn used(css: &str, page: &Mentions) -> Option<String> {
    let mut out = String::new();
    let whole = keep(css, page, &mut out)?;
    (!whole).then_some(out)
}

/// Writes the statements of `css` the page can use. Whether that was all of them; None when it is no CSS.
fn keep(css: &str, page: &Mentions, out: &mut String) -> Option<bool> {
    let (mut at, mut whole) = (0, true);
    while at < css.len() {
        let end = scan(css, at, |b| b == b'{' || b == b';' || b == b'}');
        let Some(end) = end else {
            // Nothing but space or a comment may follow the last statement.
            return without_comments(&css[at..]).trim().is_empty().then_some(whole);
        };
        if css.as_bytes()[end] == b'}' {
            return None;
        }
        if css.as_bytes()[end] == b';' {
            out.push_str(&css[at..=end]);
            at = end + 1;
            continue;
        }
        let close = closing(css, end)?;
        let prelude = without_comments(&css[at..end]);
        let prelude = prelude.trim();
        let name = prelude.to_ascii_lowercase();
        if ["@media", "@supports", "@container", "@layer"].iter().any(|group| name.starts_with(group)) {
            let mut inner = String::new();
            whole &= keep(&css[end + 1..close], page, &mut inner)?;
            // A layer named first is the weakest one, so its name stays even when nothing in it is used.
            if !inner.trim().is_empty() || name.starts_with("@layer") {
                out.push_str(&format!("{prelude}{{{inner}}}"));
            }
        } else if name.starts_with('@') || selectors(prelude).iter().any(|selector| may_match(selector, page)) {
            out.push_str(&css[at..=close]);
        } else {
            whole = false;
        }
        at = close + 1;
    }
    Some(whole)
}

/// The first byte from `from` that `wanted` says, outside comments, strings, brackets and escapes.
fn scan(css: &str, from: usize, wanted: impl Fn(u8) -> bool) -> Option<usize> {
    let bytes = css.as_bytes();
    let (mut at, mut depth) = (from, 0usize);
    while at < bytes.len() {
        match bytes[at] {
            b'\\' => at += 1,
            b'/' if bytes.get(at + 1) == Some(&b'*') => at += 3 + css[at + 2..].find("*/")?,
            quote @ (b'"' | b'\'') => {
                at += 1;
                while *bytes.get(at)? != quote {
                    at += if bytes[at] == b'\\' { 2 } else { 1 };
                }
            }
            b if depth == 0 && wanted(b) => return Some(at),
            b'(' | b'[' => depth += 1,
            b')' | b']' => depth = depth.checked_sub(1)?,
            _ => {}
        }
        at += 1;
    }
    None
}

/// Where the block opened at `open` closes.
fn closing(css: &str, open: usize) -> Option<usize> {
    let (mut at, mut depth) = (open + 1, 1);
    loop {
        at = scan(css, at, |b| b == b'{' || b == b'}')?;
        depth = if css.as_bytes()[at] == b'{' { depth + 1 } else { depth - 1 };
        if depth == 0 {
            return Some(at);
        }
        at += 1;
    }
}

fn without_comments(css: &str) -> String {
    let (mut out, mut rest) = (String::new(), css);
    while let Some(open) = rest.find("/*") {
        out.push_str(&rest[..open]);
        rest = rest[open..].find("*/").map_or("", |end| &rest[open + end + 2..]);
    }
    out + rest
}

fn selectors(list: &str) -> Vec<&str> {
    let (mut found, mut at) = (Vec::new(), 0);
    while let Some(comma) = scan(list, at, |b| b == b',') {
        found.push(&list[at..comma]);
        at = comma + 1;
    }
    found.push(&list[at..]);
    found
}

/// Whether the page mentions every class and id the selector asks for. What stands in brackets (`:not(.x)`, `[class*=x]`)
/// is not weighed: it may match without being mentioned.
fn may_match(selector: &str, page: &Mentions) -> bool {
    let mut at = 0;
    while let Some(mark) = scan(selector, at, |b| b == b'.' || b == b'#') {
        let mut name = String::new();
        let mut chars = selector[mark + 1..].char_indices().peekable();
        let mut end = selector.len();
        while let Some((i, c)) = chars.next() {
            match c {
                '\\' => match chars.next() {
                    // A name written by code point (`\31 23`) is not worked out: the rule stays.
                    Some((_, escaped)) if !escaped.is_ascii_hexdigit() => name.push(escaped),
                    _ => return true,
                },
                c if is_name(c) => name.push(c),
                _ => {
                    end = mark + 1 + i;
                    break;
                }
            }
        }
        if !page.has(&name) {
            return false;
        }
        at = end;
    }
    true
}

#[cfg(test)]
mod tests {
    use super::*;

    fn cut(css: &str, body: &str) -> Option<String> {
        used(css, &Mentions::of(body))
    }

    #[test]
    fn a_rule_of_another_page_is_left_out_and_every_other_kept() {
        let css = ":root{--a:1}h1,.gone{x:1}.card .gone{x:2}.card:hover>.title{x:3}#top{x:4}@media (min-width:1px){.gone{x:5}.card{x:6}}@media print{.gone{x:7}}";
        let kept = cut(css, "<div class=\"card\"><b class='title'></b></div>").unwrap();
        assert_eq!(kept, ":root{--a:1}h1,.gone{x:1}.card:hover>.title{x:3}@media (min-width:1px){.card{x:6}}");
    }

    #[test]
    fn what_a_selector_only_excludes_or_searches_for_does_not_drop_it() {
        let page = "<div class=\"card md:flex w-1/2\">";
        for css in [".card:not(.gone){x:1}", ".card[class*=\".gone\"]{x:1}", ".md\\:flex{x:1}", ".w-1\\/2{x:1}", ".\\31 23{x:1}", ":is(.gone,.card){x:1}"] {
            assert_eq!(cut(css, page), None, "{css}");
        }
        assert_eq!(cut(".lg\\:flex{x:1}", page).unwrap(), "");
    }

    #[test]
    fn a_class_a_script_of_the_page_adds_is_one_the_page_mentions() {
        assert_eq!(cut(".js-motion .card{opacity:0}", "<script>document.documentElement.classList.add('js-motion')</script><i class=card>"), None);
        assert_eq!(cut(".js-motion{opacity:0}", "<style>.js-motion{}</style><i class=card>").unwrap(), "", "a stylesheet's own words are no mention");
    }

    #[test]
    fn faces_movements_and_layer_names_stay_and_strings_and_comments_are_no_code() {
        let css = "@import url(a;b.css);@layer base{.gone{x:1}}@font-face{font-family:\"a}\"}@keyframes k{0%{x:1}to{x:2}}/* } .gone{ */.card::before{content:\"}{\"}.gone{x:url(data:;})}";
        assert_eq!(cut(css, "<i class=card>").unwrap(), "@import url(a;b.css);@layer base{}@font-face{font-family:\"a}\"}@keyframes k{0%{x:1}to{x:2}}/* } .gone{ */.card::before{content:\"}{\"}");
    }

    #[test]
    fn text_that_is_no_css_is_carried_whole() {
        for css in [".gone{x:1", ".gone{x:1}}", ".gone{x:1} .card", ".gone{x:\"1}"] {
            assert_eq!(cut(css, "<i class=card>"), None, "{css}");
        }
    }

    #[test]
    fn each_file_follows_its_own_rules_and_one_that_lost_none_is_not_loaded() {
        let page = "<html><head><style data-theme=\"t\" data-fc-sheets=\"/fonts.css?v=1 /t.css?v=1\">@font-face{x:1}/*fc-sheet*/.gone{x:1}.card{x:2}</style><style>.gone{x:3}</style></head><body class=\"card\"><p data-fc-sheets=\"x\"></p></body></html>";
        assert_eq!(
            trimmed(page),
            "<html><head><style data-theme=\"t\">@font-face{x:1}</style><style data-theme=\"t\">.card{x:2}</style><link rel=\"stylesheet\" href=\"/t.css?v=1\" media=\"print\" onload=\"this.onload=null;this.media='all'\"/><noscript><link rel=\"stylesheet\" href=\"/t.css?v=1\"/></noscript><style>.gone{x:3}</style></head><body class=\"card\"><p data-fc-sheets=\"x\"></p></body></html>"
        );
        let unnamed = page.replace("/fonts.css?v=1 ", "");
        assert!(trimmed(&unnamed).contains("<style data-theme=\"t\">@font-face{x:1}/*fc-sheet*/.gone{x:1}.card{x:2}</style>"), "carried whole");
    }
}
