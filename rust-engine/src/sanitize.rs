use std::collections::HashMap;

const SAFE_NAMED_COLORS: &[&str] = &[
    "black", "white", "red", "crimson", "darkred", "rose", "pink", "coral", "tomato",
    "orange", "gold", "yellow", "olive", "lime", "green", "darkgreen", "forestgreen",
    "teal", "cyan", "aqua", "turquoise", "blue", "royalblue", "steelblue", "darkblue",
    "navy", "indigo", "purple", "violet", "magenta", "fuchsia", "brown", "maroon",
    "gray", "grey", "darkgray", "lightgray", "silver", "slate",
];

pub fn slugify(text: &str, counts: &mut HashMap<String, usize>) -> String {
    let mut base = String::new();
    let mut prev_dash = false;
    for ch in text.chars() {
        if ch.is_alphanumeric() {
            for lower in ch.to_lowercase() {
                base.push(lower);
            }
            prev_dash = false;
        } else if (ch.is_whitespace() || ch == '-' || ch == '_') && !prev_dash && !base.is_empty() {
            base.push('-');
            prev_dash = true;
        }
    }
    let trimmed = base.trim_matches('-').to_string();
    let slug = if trimmed.is_empty() {
        "section".to_string()
    } else {
        trimmed
    };
    let entry = counts.entry(slug.clone()).or_insert(0);
    let current = *entry;
    *entry += 1;
    if current == 0 {
        slug
    } else {
        format!("{}-{}", slug, current)
    }
}

pub fn sanitize_href(raw: &str) -> String {
    let trimmed = raw.trim();
    let lower = trimmed.to_lowercase();
    if lower.starts_with("http://")
        || lower.starts_with("https://")
        || lower.starts_with("mailto:")
        || lower.starts_with('#')
        || lower.starts_with('/')
        || lower.starts_with("./")
        || lower.starts_with("../")
    {
        trimmed.to_string()
    } else {
        "#".to_string()
    }
}

pub fn sanitize_css_color(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.len() > 48 {
        return None;
    }
    if let Some(hex) = trimmed.strip_prefix('#') {
        if matches!(hex.len(), 3 | 4 | 6 | 8) && hex.chars().all(|c| c.is_ascii_hexdigit()) {
            return Some(trimmed.to_string());
        }
        return None;
    }
    let lower = trimmed.to_lowercase();
    if SAFE_NAMED_COLORS.contains(&lower.as_str()) {
        return Some(lower);
    }
    None
}
