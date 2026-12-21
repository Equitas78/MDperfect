use pulldown_cmark::{Alignment, CodeBlockKind, Event, HeadingLevel, Options, Parser, Tag, TagEnd};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use wasm_bindgen::prelude::*;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DocumentAst {
    pub blocks: Vec<BlockNode>,
    pub outline: Vec<OutlineItem>,
    pub stats: DocumentStats,
    pub engine: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct OutlineItem {
    pub id: String,
    pub level: u8,
    pub text: String,
    pub line: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DocumentStats {
    pub words: usize,
    pub chars: usize,
    pub lines: usize,
    pub reading_minutes: usize,
    pub headings: usize,
    pub diagrams: usize,
    pub tables: usize,
    pub tasks_total: usize,
    pub tasks_done: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum InlineNode {
    Text { value: String },
    Strong { children: Vec<InlineNode> },
    Emphasis { children: Vec<InlineNode> },
    Strikethrough { children: Vec<InlineNode> },
    Code { value: String },
    Link { href: String, title: Option<String>, children: Vec<InlineNode> },
    Image { src: String, alt: String, title: Option<String> },
    FootnoteRef { label: String },
    LineBreak,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ListItemNode {
    pub line: usize,
    pub checked: Option<bool>,
    pub children: Vec<InlineNode>,
    pub nested: Vec<BlockNode>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FootnoteDef {
    pub label: String,
    pub content: Vec<InlineNode>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum BlockNode {
    Heading {
        id: String,
        level: u8,
        line: usize,
        children: Vec<InlineNode>,
    },
    Paragraph {
        line: usize,
        children: Vec<InlineNode>,
    },
    CodeBlock {
        line: usize,
        language: String,
        code: String,
    },
    MermaidDiagram {
        id: String,
        line: usize,
        code: String,
    },
    Blockquote {
        line: usize,
        children: Vec<BlockNode>,
    },
    Callout {
        line: usize,
        variant: String,
        title: String,
        children: Vec<BlockNode>,
    },
    List {
        line: usize,
        ordered: bool,
        start: u64,
        items: Vec<ListItemNode>,
    },
    Table {
        line: usize,
        alignments: Vec<String>,
        headers: Vec<Vec<InlineNode>>,
        rows: Vec<Vec<Vec<InlineNode>>>,
    },
    ThematicBreak {
        line: usize,
    },
    Footnotes {
        line: usize,
        items: Vec<FootnoteDef>,
    },
}

fn byte_offset_to_line(source: &str, offset: usize) -> usize {
    let clamped = offset.min(source.len());
    source[..clamped].bytes().filter(|&b| b == b'\n').count() + 1
}

fn slugify(text: &str, counts: &mut HashMap<String, usize>) -> String {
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

fn sanitize_href(raw: &str) -> String {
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

fn flatten_inline_text(nodes: &[InlineNode]) -> String {
    let mut out = String::new();
    for node in nodes {
        match node {
            InlineNode::Text { value } | InlineNode::Code { value } => out.push_str(value),
            InlineNode::Strong { children }
            | InlineNode::Emphasis { children }
            | InlineNode::Strikethrough { children }
            | InlineNode::Link { children, .. } => out.push_str(&flatten_inline_text(children)),
            InlineNode::Image { alt, .. } => out.push_str(alt),
            InlineNode::FootnoteRef { label } => {
                out.push('[');
                out.push_str(label);
                out.push(']');
            }
            InlineNode::LineBreak => out.push(' '),
        }
    }
    out
}

fn heading_level_u8(level: HeadingLevel) -> u8 {
    match level {
        HeadingLevel::H1 => 1,
        HeadingLevel::H2 => 2,
        HeadingLevel::H3 => 3,
        HeadingLevel::H4 => 4,
        HeadingLevel::H5 => 5,
        HeadingLevel::H6 => 6,
    }
}

/// Parse Markdown into a deterministic JSON AST with outline, Mermaid blocks,
/// source-line mappings, and reading metrics.
pub fn parse_markdown_ast(source: &str) -> DocumentAst {
    let mut options = Options::empty();
    options.insert(Options::ENABLE_TABLES);
    options.insert(Options::ENABLE_FOOTNOTES);
    options.insert(Options::ENABLE_STRIKETHROUGH);
    options.insert(Options::ENABLE_TASKLISTS);
    options.insert(Options::ENABLE_SMART_PUNCTUATION);

    let parser = Parser::new_ext(source, options).into_offset_iter();
    let events: Vec<(Event<'_>, std::ops::Range<usize>)> = parser.collect();

    let mut blocks: Vec<BlockNode> = Vec::new();
    let mut outline: Vec<OutlineItem> = Vec::new();
    let mut slug_counts: HashMap<String, usize> = HashMap::new();
    let mut footnotes: Vec<FootnoteDef> = Vec::new();
    let mut diagram_count: usize = 0;
    let mut table_count: usize = 0;
    let mut tasks_total: usize = 0;
    let mut tasks_done: usize = 0;

    let mut idx = 0;
    while idx < events.len() {
        let (ref event, ref range) = events[idx];
        let line = byte_offset_to_line(source, range.start);
        match event {
            Event::Start(Tag::Heading { level, .. }) => {
                let lvl = heading_level_u8(*level);
                idx += 1;
                let children = collect_inlines(&events, &mut idx, |e| {
                    matches!(e, Event::End(TagEnd::Heading(_)))
                });
                let plain = flatten_inline_text(&children);
                let id = slugify(&plain, &mut slug_counts);
                outline.push(OutlineItem {
                    id: id.clone(),
                    level: lvl,
                    text: plain,
                    line,
                });
                blocks.push(BlockNode::Heading {
                    id,
                    level: lvl,
                    line,
                    children,
                });
            }
            Event::Start(Tag::Paragraph) => {
                idx += 1;
                let children = collect_inlines(&events, &mut idx, |e| {
                    matches!(e, Event::End(TagEnd::Paragraph))
                });
                if !children.is_empty() {
                    blocks.push(BlockNode::Paragraph { line, children });
                }
            }
            Event::Start(Tag::CodeBlock(kind)) => {
                let language = match kind {
                    CodeBlockKind::Fenced(lang) => lang
                        .split_whitespace()
                        .next()
                        .unwrap_or("")
                        .to_lowercase(),
                    CodeBlockKind::Indented => String::new(),
                };
                idx += 1;
                let mut code = String::new();
                while idx < events.len() {
                    match &events[idx].0 {
                        Event::Text(t) | Event::Code(t) => code.push_str(t),
                        Event::End(TagEnd::CodeBlock) => {
                            idx += 1;
                            break;
                        }
                        _ => {}
                    }
                    idx += 1;
                }
                let trimmed = code.trim_end_matches('\n').to_string();
                if language == "mermaid" {
                    diagram_count += 1;
                    blocks.push(BlockNode::MermaidDiagram {
                        id: format!("mermaid-{}-{}", line, diagram_count),
                        line,
                        code: trimmed,
                    });
                } else {
                    blocks.push(BlockNode::CodeBlock {
                        line,
                        language,
                        code: trimmed,
                    });
                }
            }
            Event::Start(Tag::Table(aligns)) => {
                table_count += 1;
                let alignments = aligns
                    .iter()
                    .map(|a| match a {
                        Alignment::Left => "left".to_string(),
                        Alignment::Center => "center".to_string(),
                        Alignment::Right => "right".to_string(),
                        Alignment::None => "left".to_string(),
                    })
                    .collect();
                idx += 1;
                let mut headers: Vec<Vec<InlineNode>> = Vec::new();
                let mut rows: Vec<Vec<Vec<InlineNode>>> = Vec::new();
                let mut in_head = false;
                let mut current_row: Vec<Vec<InlineNode>> = Vec::new();

                while idx < events.len() {
                    match &events[idx].0 {
                        Event::Start(Tag::TableHead) => {
                            in_head = true;
                            idx += 1;
                        }
                        Event::End(TagEnd::TableHead) => {
                            in_head = false;
                            idx += 1;
                        }
                        Event::Start(Tag::TableRow) => {
                            current_row = Vec::new();
                            idx += 1;
                        }
                        Event::End(TagEnd::TableRow) => {
                            if !in_head {
                                rows.push(std::mem::take(&mut current_row));
                            }
                            idx += 1;
                        }
                        Event::Start(Tag::TableCell) => {
                            idx += 1;
                            let cell = collect_inlines(&events, &mut idx, |e| {
                                matches!(e, Event::End(TagEnd::TableCell))
                            });
                            if in_head {
                                headers.push(cell);
                            } else {
                                current_row.push(cell);
                            }
                        }
                        Event::End(TagEnd::Table) => {
                            idx += 1;
                            break;
                        }
                        _ => {
                            idx += 1;
                        }
                    }
                }
                blocks.push(BlockNode::Table {
                    line,
                    alignments,
                    headers,
                    rows,
                });
            }
            Event::Start(Tag::List(start_opt)) => {
                let ordered = start_opt.is_some();
                let start = start_opt.unwrap_or(1);
                idx += 1;
                let mut items: Vec<ListItemNode> = Vec::new();
                while idx < events.len() {
                    match &events[idx].0 {
                        Event::Start(Tag::Item) => {
                            let item_line = byte_offset_to_line(source, events[idx].1.start);
                            idx += 1;
                            let mut checked: Option<bool> = None;
                            if idx < events.len() {
                                if let Event::TaskListMarker(done) = events[idx].0 {
                                    checked = Some(done);
                                    tasks_total += 1;
                                    if done {
                                        tasks_done += 1;
                                    }
                                    idx += 1;
                                }
                            }
                            let children = collect_inlines(&events, &mut idx, |e| {
                                matches!(e, Event::End(TagEnd::Item))
                            });
                            items.push(ListItemNode {
                                line: item_line,
                                checked,
                                children,
                                nested: Vec::new(),
                            });
                        }
                        Event::End(TagEnd::List(_)) => {
                            idx += 1;
                            break;
                        }
                        _ => {
                            idx += 1;
                        }
                    }
                }
                blocks.push(BlockNode::List {
                    line,
                    ordered,
                    start,
                    items,
                });
            }
            Event::Start(Tag::BlockQuote(_)) => {
                idx += 1;
                let children = collect_inlines(&events, &mut idx, |e| {
                    matches!(e, Event::End(TagEnd::BlockQuote(_)))
                });
                let plain = flatten_inline_text(&children);
                if let Some((variant, rest)) = detect_callout(&plain) {
                    blocks.push(BlockNode::Callout {
                        line,
                        variant: variant.to_lowercase(),
                        title: variant.to_string(),
                        children: vec![BlockNode::Paragraph {
                            line,
                            children: vec![InlineNode::Text { value: rest }],
                        }],
                    });
                } else {
                    blocks.push(BlockNode::Blockquote {
                        line,
                        children: vec![BlockNode::Paragraph { line, children }],
                    });
                }
            }
            Event::Start(Tag::FootnoteDefinition(label)) => {
                let lbl = label.to_string();
                idx += 1;
                let content = collect_inlines(&events, &mut idx, |e| {
                    matches!(e, Event::End(TagEnd::FootnoteDefinition))
                });
                footnotes.push(FootnoteDef {
                    label: lbl,
                    content,
                });
            }
            Event::Rule => {
                blocks.push(BlockNode::ThematicBreak { line });
                idx += 1;
            }
            _ => {
                idx += 1;
            }
        }
    }

    if !footnotes.is_empty() {
        let total_lines = source.lines().count().max(1);
        blocks.push(BlockNode::Footnotes {
            line: total_lines,
            items: footnotes,
        });
    }

    let words = source.split_whitespace().count();
    let chars = source.chars().count();
    let lines = source.lines().count().max(1);
    let reading_minutes = ((words as f64) / 220.0).ceil().max(1.0) as usize;

    let stats = DocumentStats {
        words,
        chars,
        lines,
        reading_minutes: if words == 0 { 0 } else { reading_minutes },
        headings: outline.len(),
        diagrams: diagram_count,
        tables: table_count,
        tasks_total,
        tasks_done,
    };

    DocumentAst {
        blocks,
        outline,
        stats,
        engine: "rust-wasm".to_string(),
    }
}

fn detect_callout(text: &str) -> Option<(&'static str, String)> {
    let trimmed = text.trim();
    for (prefix, label) in [
        ("[!NOTE]", "Note"),
        ("[!TIP]", "Tip"),
        ("[!IMPORTANT]", "Important"),
        ("[!WARNING]", "Warning"),
        ("[!CAUTION]", "Caution"),
    ] {
        if let Some(rest) = trimmed.strip_prefix(prefix) {
            return Some((label, rest.trim().to_string()));
        }
    }
    None
}

fn collect_inlines<F>(
    events: &[(Event<'_>, std::ops::Range<usize>)],
    idx: &mut usize,
    is_end: F,
) -> Vec<InlineNode>
where
    F: Fn(&Event<'_>) -> bool,
{
    let mut out = Vec::new();
    while *idx < events.len() {
        if is_end(&events[*idx].0) {
            *idx += 1;
            break;
        }
        match &events[*idx].0 {
            Event::Text(t) => {
                out.push(InlineNode::Text {
                    value: t.to_string(),
                });
                *idx += 1;
            }
            Event::Code(c) => {
                out.push(InlineNode::Code {
                    value: c.to_string(),
                });
                *idx += 1;
            }
            Event::SoftBreak | Event::HardBreak => {
                out.push(InlineNode::LineBreak);
                *idx += 1;
            }
            Event::FootnoteReference(label) => {
                out.push(InlineNode::FootnoteRef {
                    label: label.to_string(),
                });
                *idx += 1;
            }
            Event::Start(Tag::Strong) => {
                *idx += 1;
                let children = collect_inlines(events, idx, |e| matches!(e, Event::End(TagEnd::Strong)));
                out.push(InlineNode::Strong { children });
            }
            Event::Start(Tag::Emphasis) => {
                *idx += 1;
                let children =
                    collect_inlines(events, idx, |e| matches!(e, Event::End(TagEnd::Emphasis)));
                out.push(InlineNode::Emphasis { children });
            }
            Event::Start(Tag::Strikethrough) => {
                *idx += 1;
                let children = collect_inlines(events, idx, |e| {
                    matches!(e, Event::End(TagEnd::Strikethrough))
                });
                out.push(InlineNode::Strikethrough { children });
            }
            Event::Start(Tag::Link {
                dest_url, title, ..
            }) => {
                let href = sanitize_href(dest_url);
                let title_opt = if title.is_empty() {
                    None
                } else {
                    Some(title.to_string())
                };
                *idx += 1;
                let children =
                    collect_inlines(events, idx, |e| matches!(e, Event::End(TagEnd::Link)));
                out.push(InlineNode::Link {
                    href,
                    title: title_opt,
                    children,
                });
            }
            Event::Start(Tag::Image {
                dest_url, title, ..
            }) => {
                let src = sanitize_href(dest_url);
                let title_opt = if title.is_empty() {
                    None
                } else {
                    Some(title.to_string())
                };
                *idx += 1;
                let children =
                    collect_inlines(events, idx, |e| matches!(e, Event::End(TagEnd::Image)));
                let alt = flatten_inline_text(&children);
                out.push(InlineNode::Image {
                    src,
                    alt,
                    title: title_opt,
                });
            }
            _ => {
                *idx += 1;
            }
        }
    }
    out
}

/// Toggle a Markdown GFM task list item (`[ ]` <-> `[x]`) on a 1-indexed line.
#[wasm_bindgen]
pub fn toggle_task_line(source: &str, target_line: usize) -> String {
    if target_line == 0 {
        return source.to_string();
    }
    let lines: Vec<&str> = source.split('\n').collect();
    let idx = target_line - 1;
    if idx >= lines.len() {
        return source.to_string();
    }
    let mut owned: Vec<String> = lines.into_iter().map(|l| l.to_string()).collect();
    let line = &owned[idx];
    if let Some(pos) = line.find("[ ]") {
        let mut updated = String::with_capacity(line.len());
        updated.push_str(&line[..pos]);
        updated.push_str("[x]");
        updated.push_str(&line[pos + 3..]);
        owned[idx] = updated;
    } else if let Some(pos) = line.find("[x]").or_else(|| line.find("[X]")) {
        let mut updated = String::with_capacity(line.len());
        updated.push_str(&line[..pos]);
        updated.push_str("[ ]");
        updated.push_str(&line[pos + 3..]);
        owned[idx] = updated;
    }
    owned.join("\n")
}

/// WASM entry point: parses Markdown and returns a JSON-serialized DocumentAst.
#[wasm_bindgen]
pub fn parse_markdown_json(source: &str) -> String {
    let ast = parse_markdown_ast(source);
    serde_json::to_string(&ast).unwrap_or_else(|_| "{}".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_headings_mermaid_and_tasks() {
        let md = "# Spec\n\n- [ ] Build WASM\n- [x] Design AST\n\n```mermaid\ngraph LR\n  A --> B\n```\n";
        let ast = parse_markdown_ast(md);
        assert_eq!(ast.outline.len(), 1);
        assert_eq!(ast.outline[0].id, "spec");
        assert_eq!(ast.stats.diagrams, 1);
        assert_eq!(ast.stats.tasks_total, 2);
        assert_eq!(ast.stats.tasks_done, 1);
    }

    #[test]
    fn toggles_task_line_in_place() {
        let md = "- [ ] First\n- [x] Second";
        assert_eq!(toggle_task_line(md, 1), "- [x] First\n- [x] Second");
        assert_eq!(toggle_task_line(md, 2), "- [ ] First\n- [ ] Second");
    }

    #[test]
    fn sanitizes_javascript_links() {
        assert_eq!(sanitize_href("javascript:alert(1)"), "#");
        assert_eq!(sanitize_href("https://example.com"), "https://example.com");
    }
}
