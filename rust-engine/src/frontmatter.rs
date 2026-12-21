use crate::ast::{FrontmatterEntry, FrontmatterValue};

fn unquote_scalar(raw: &str) -> String {
    let trimmed = raw.trim();
    if trimmed.len() >= 2
        && ((trimmed.starts_with('"') && trimmed.ends_with('"'))
            || (trimmed.starts_with('\'') && trimmed.ends_with('\'')))
    {
        return trimmed[1..trimmed.len() - 1].to_string();
    }
    trimmed.to_string()
}

/// Extracts leading YAML frontmatter delimited by `---` lines.
/// Returns `(entries, body_byte_offset, body_line_offset)`.
pub fn extract_frontmatter(source: &str) -> (Vec<FrontmatterEntry>, usize, usize) {
    let lines: Vec<&str> = source.split('\n').collect();
    if lines.len() < 3 || lines[0].trim() != "---" {
        return (Vec::new(), 0, 0);
    }

    let mut closing_idx: Option<usize> = None;
    for (idx, line) in lines.iter().enumerate().skip(1) {
        let trimmed = line.trim();
        if trimmed == "---" || trimmed == "..." {
            closing_idx = Some(idx);
            break;
        }
    }

    let Some(close_line) = closing_idx else {
        return (Vec::new(), 0, 0);
    };

    let mut entries: Vec<FrontmatterEntry> = Vec::new();
    let mut i = 1;
    while i < close_line {
        let line = lines[i];
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            i += 1;
            continue;
        }

        if let Some((raw_key, raw_val)) = line.split_once(':') {
            let key = raw_key.trim();
            if !key.is_empty()
                && key
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-' || c == '.')
            {
                let val_trimmed = raw_val.trim();
                if val_trimmed.starts_with('[') && val_trimmed.ends_with(']') {
                    let items: Vec<String> = val_trimmed[1..val_trimmed.len() - 1]
                        .split(',')
                        .map(unquote_scalar)
                        .filter(|s| !s.is_empty())
                        .collect();
                    entries.push(FrontmatterEntry {
                        key: key.to_string(),
                        value: FrontmatterValue::List(items),
                    });
                    i += 1;
                    continue;
                }

                if val_trimmed.is_empty() {
                    let mut list_items: Vec<String> = Vec::new();
                    let mut j = i + 1;
                    while j < close_line {
                        let next = lines[j];
                        let next_trimmed = next.trim();
                        if next.starts_with(' ') || next.starts_with('\t') {
                            if let Some(rest) = next_trimmed.strip_prefix("- ") {
                                let scalar = unquote_scalar(rest);
                                if !scalar.is_empty() {
                                    list_items.push(scalar);
                                }
                                j += 1;
                                continue;
                            }
                        }
                        if next_trimmed.is_empty() {
                            j += 1;
                            continue;
                        }
                        break;
                    }
                    if !list_items.is_empty() {
                        entries.push(FrontmatterEntry {
                            key: key.to_string(),
                            value: FrontmatterValue::List(list_items),
                        });
                        i = j;
                        continue;
                    }
                }

                entries.push(FrontmatterEntry {
                    key: key.to_string(),
                    value: FrontmatterValue::Scalar(unquote_scalar(val_trimmed)),
                });
            }
        }
        i += 1;
    }

    if entries.is_empty() {
        return (Vec::new(), 0, 0);
    }

    let body_line_offset = close_line + 1;
    let body_byte_offset: usize = lines[..body_line_offset]
        .iter()
        .map(|l| l.len() + 1)
        .sum::<usize>()
        .min(source.len());

    (entries, body_byte_offset, body_line_offset)
}
