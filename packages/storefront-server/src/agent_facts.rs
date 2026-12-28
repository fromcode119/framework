//! The facts a page states about itself as structured data (`<script type="application/ld+json">`, what search engines
//! read), set at the top of the page's text so an AI agent reads first what the page is: a product's price,
//! availability, brand and rating; an article's author and dates; an event's date and place. Only what the page's own
//! data says, never a guess; a page with none gets none.

use serde_json::Value;

/// The kinds a page is about, in the order one is chosen when a page states several (a product page also states the
/// organisation that sells it, which is no answer to "what is this page").
const MAIN_KINDS: [&str; 10] = ["Product", "Course", "Event", "Recipe", "Service", "Article", "BlogPosting", "NewsArticle", "FAQPage", "LocalBusiness"];

/// `key: value` lines for the page's main entity, values already quoted for YAML.
pub fn of(html: &str, lower: &str) -> Vec<(String, String)> {
    let entities = entities(html, lower);
    let Some(main) = MAIN_KINDS.iter().find_map(|kind| entities.iter().find(|entity| is_kind(entity, kind))) else {
        return Vec::new();
    };
    let mut facts = Vec::new();
    let mut put = |key: &str, value: Option<String>| {
        if let Some(value) = value.map(|v| v.trim().to_string()).filter(|v| !v.is_empty()) {
            facts.push((key.to_string(), value));
        }
    };
    put("type", kind(main));
    put("name", text(main.get("name")).or_else(|| text(main.get("headline"))));
    put("brand", name(main.get("brand")));
    put("category", text(main.get("category")));
    put("sku", text(main.get("sku")));
    let offer = first(main.get("offers"));
    put("price", prices(main.get("offers")));
    put("availability", offer.and_then(|o| text(o.get("availability"))).map(|a| a.rsplit('/').next().unwrap_or(&a).to_string()));
    put("rating", main.get("aggregateRating").and_then(rating));
    put("author", name(main.get("author")));
    put("provider", name(main.get("provider")).or_else(|| name(main.get("organizer"))));
    put("published", text(main.get("datePublished")));
    put("updated", text(main.get("dateModified")));
    put("starts", text(main.get("startDate")));
    put("ends", text(main.get("endDate")));
    put("location", name(main.get("location")).or_else(|| address(main.get("address"))));
    put("telephone", text(main.get("telephone")));
    facts
}

/// Every entity in the page's structured data: each script's top level, arrays and `@graph` flattened.
fn entities(html: &str, lower: &str) -> Vec<Value> {
    let mut found = Vec::new();
    let mut from = 0;
    while let Some(at) = lower[from..].find("<script") {
        let open = from + at;
        let Some(close_tag) = lower[open..].find('>') else { break };
        let start = open + close_tag + 1;
        let Some(end) = lower[start..].find("</script") else { break };
        let end = start + end;
        from = end;
        if !lower[open..start].contains("application/ld+json") {
            continue;
        }
        if let Ok(value) = serde_json::from_str::<Value>(html[start..end].trim()) {
            flatten(value, &mut found);
        }
    }
    found
}

fn flatten(value: Value, into: &mut Vec<Value>) {
    match value {
        Value::Array(items) => items.into_iter().for_each(|item| flatten(item, into)),
        Value::Object(mut object) => {
            if let Some(graph) = object.remove("@graph") {
                flatten(graph, into);
            }
            if object.contains_key("@type") {
                into.push(Value::Object(object));
            }
        }
        _ => {}
    }
}

fn kinds(entity: &Value) -> Vec<String> {
    match entity.get("@type") {
        Some(Value::String(kind)) => vec![kind.clone()],
        Some(Value::Array(kinds)) => kinds.iter().filter_map(|k| k.as_str().map(str::to_string)).collect(),
        _ => Vec::new(),
    }
}

fn is_kind(entity: &Value, kind: &str) -> bool {
    kinds(entity).iter().any(|k| k == kind)
}

fn kind(entity: &Value) -> Option<String> {
    kinds(entity).into_iter().next()
}

/// A plain value as text: a string, or a number as written.
fn text(value: Option<&Value>) -> Option<String> {
    match value? {
        Value::String(text) => Some(text.clone()),
        Value::Number(number) => Some(number.to_string()),
        Value::Array(items) => text(items.first()),
        _ => None,
    }
}

/// The name of a thing given as text or as an object with a `name` (a brand, an author, a place).
fn name(value: Option<&Value>) -> Option<String> {
    match value? {
        Value::Object(_) => text(value?.get("name")),
        Value::Array(items) => {
            let names: Vec<String> = items.iter().filter_map(|item| name(Some(item))).collect();
            Some(names.join(", ")).filter(|n| !n.is_empty())
        }
        other => text(Some(other)),
    }
}

fn first(value: Option<&Value>) -> Option<&Value> {
    match value? {
        Value::Array(items) => items.first(),
        other => Some(other),
    }
}

/// The price of the first offer; a plan sold by the month and by the year states each: "149 GBP a month, 1490 GBP a year".
fn prices(offers: Option<&Value>) -> Option<String> {
    let periods: Vec<String> = match offers? {
        Value::Array(items) => items.iter().filter_map(|offer| Some(format!("{} {}", price(offer)?, period(offer)?))).collect(),
        offer => period(offer).and_then(|period| Some(format!("{} {period}", price(offer)?))).into_iter().collect(),
    };
    if periods.is_empty() {
        return first(offers).and_then(price);
    }
    Some(periods.join(", "))
}

/// How often an offer's price is paid, from the UN/CEFACT code of its price specification.
fn period(offer: &Value) -> Option<&'static str> {
    match text(first(offer.get("priceSpecification"))?.get("unitCode"))?.as_str() {
        "DAY" => Some("a day"),
        "WEE" => Some("a week"),
        "MON" => Some("a month"),
        "ANN" => Some("a year"),
        _ => None,
    }
}

/// "63.00 EUR", or a range "20.00–40.00 EUR" for an aggregate offer.
fn price(offer: &Value) -> Option<String> {
    let currency = text(offer.get("priceCurrency")).unwrap_or_default();
    let amount = text(offer.get("price")).or_else(|| {
        let low = text(offer.get("lowPrice"))?;
        Some(match text(offer.get("highPrice")) {
            Some(high) if high != low => format!("{low}–{high}"),
            _ => low,
        })
    })?;
    Some(format!("{amount} {currency}").trim().to_string())
}

/// "4.8 of 5 from 37 reviews".
fn rating(rating: &Value) -> Option<String> {
    let value = text(rating.get("ratingValue"))?;
    let best = text(rating.get("bestRating")).unwrap_or_else(|| "5".into());
    let count = text(rating.get("reviewCount")).or_else(|| text(rating.get("ratingCount")));
    Some(match count {
        Some(count) => format!("{value} of {best} from {count} reviews"),
        None => format!("{value} of {best}"),
    })
}

fn address(value: Option<&Value>) -> Option<String> {
    let value = value?;
    if let Some(text) = value.as_str() {
        return Some(text.to_string());
    }
    let parts: Vec<String> = ["streetAddress", "addressLocality", "addressCountry"].iter().filter_map(|key| name(value.get(*key))).collect();
    Some(parts.join(", ")).filter(|a| !a.is_empty())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn facts(html: &str) -> Vec<(String, String)> {
        of(html, &html.to_ascii_lowercase())
    }

    #[test]
    fn a_plan_states_its_price_for_each_period() {
        let html = r#"<script type="application/ld+json">{"@type":"Service","name":"Sites","offers":[{"@type":"Offer","price":149,"priceCurrency":"GBP","priceSpecification":{"@type":"UnitPriceSpecification","unitCode":"MON"}},{"@type":"Offer","price":1490,"priceCurrency":"GBP","priceSpecification":{"@type":"UnitPriceSpecification","unitCode":"ANN"}}]}</script>"#;
        assert!(facts(html).contains(&("price".into(), "149 GBP a month, 1490 GBP a year".into())), "{:?}", facts(html));
    }

    #[test]
    fn a_product_page_states_what_is_sold_for_how_much_and_whether_it_is_there() {
        let html = r#"<head><script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"Organization","name":"Shop"},{"@type":"Product","name":"Box","brand":{"@type":"Brand","name":"Shop"},"offers":{"@type":"Offer","price":"63.00","priceCurrency":"EUR","availability":"https://schema.org/InStock"},"aggregateRating":{"@type":"AggregateRating","ratingValue":4.8,"reviewCount":37}}]}</script></head>"#;
        assert_eq!(
            facts(html),
            vec![
                ("type".into(), "Product".into()),
                ("name".into(), "Box".into()),
                ("brand".into(), "Shop".into()),
                ("price".into(), "63.00 EUR".into()),
                ("availability".into(), "InStock".into()),
                ("rating".into(), "4.8 of 5 from 37 reviews".into()),
            ]
        );
    }

    #[test]
    fn an_article_states_who_wrote_it_and_when() {
        let html = r#"<script type="application/ld+json">[{"@type":"Organization","name":"Site"},{"@type":["BlogPosting"],"headline":"Numbers","author":[{"@type":"Person","name":"Ana"}],"datePublished":"2026-11-18"}]</script>"#;
        let facts = facts(html);
        assert!(facts.contains(&("type".into(), "BlogPosting".into())), "{facts:?}");
        assert!(facts.contains(&("name".into(), "Numbers".into())));
        assert!(facts.contains(&("author".into(), "Ana".into())));
        assert!(facts.contains(&("published".into(), "2026-11-18".into())));
    }

    #[test]
    fn a_page_with_no_main_entity_or_broken_data_states_nothing() {
        assert!(facts(r#"<script type="application/ld+json">{"@type":"Organization","name":"Site"}</script>"#).is_empty());
        assert!(facts(r#"<script type="application/ld+json">{not json</script>"#).is_empty());
        assert!(facts(r#"<script>var x = {"@type":"Product"}</script>"#).is_empty());
    }
}
