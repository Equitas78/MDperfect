use pulldown_cmark::{Alignment, CodeBlockKind, Event, HeadingLevel, Options, Parser, Tag, TagEnd};
use std::collections::HashMap;
use std::ops::Range;

use crate::ast::{
    BlockNode, DocumentAst, DocumentStats, FootnoteDef, InlineNode, ListItemNode, OutlineItem,
};
use crate::frontmatter::extract_frontmatter;
use crate::inline::{collect_inlines, flatten_inline_text};
use crate::sanitize::slugify;

const WORDS_PER_MINUTE: f64 = 220.0;

fn byte_offset_to_line(source: &str, offset: usize) -> usize {
    let mut clamped = offset.min(source.len());
    while clamped > 0 && !source.is_char_boundary(clamped) {
        clamped -= 1;
    }
    source[..clamped].bytes().filter(|&b| b == b'\n').count() + 1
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

fn parse_table_block(
    events: &[(Event<'_>, Range<usize>)],
    idx: &mut usize,
    aligns: &[Alignment],
    line: usize,
) -> BlockNode {
    let alignments = aligns
        .iter()
        .map(|a| match a {
            Alignment::Center => "center".to_string(),
            Alignment::Right => "right".to_string(),
            Alignment::Left | Alignment::None => "left".to_string(),
        })
        .collect();

    let mut headers: Vec<Vec<InlineNode>> = Vec::new();
    let mut rows: Vec<Vec<Vec<InlineNode>>> = Vec::new();
    let mut in_head = false;
    let mut current_row: Vec<Vec<InlineNode>> = Vec::new();

    while *idx < events.len() {
        match &events[*idx].0 {
            Event::Start(Tag::TableHead) => {
                in_head = true;
                *idx += 1;
            }
            Event::End(TagEnd::TableHead) => {
                in_head = false;
                *idx += 1;
            }
            Event::Start(Tag::TableRow) => {
                current_row = Vec::new();
                *idx += 1;
            }
            Event::End(TagEnd::TableRow) => {
                if !in_head {
                    rows.push(std::mem::take(&mut current_row));
                }
                *idx += 1;
            }
            Event::Start(Tag::TableCell) => {
                *idx += 1;
                let cell = collect_inlines(events, idx, |e| matches!(e, Event::End(TagEnd::TableCell)));
                if in_head {
                    headers.push(cell);
                } else {
                    current_row.push(cell);
                }
            }
            Event::End(TagEnd::Table) => {
                *idx += 1;
                break;
            }
            _ => {
                *idx += 1;
            }
        }
    }

    BlockNode::Table {
        line,
        alignments,
        headers,
        rows,
    }
}

fn parse_list_block(
    body: &str,
    line_offset: usize,
    events: &[(Event<'_>, Range<usize>)],
    idx: &mut usize,
    start_opt: Option<u64>,
    line: usize,
    tasks_total: &mut usize,
    tasks_done: &mut usize,
) -> BlockNode {
    let ordered = start_opt.is_some();
    let start = start_opt.unwrap_or(1);
    let mut items: Vec<ListItemNode> = Vec::new();

    while *idx < events.len() {
        match &events[*idx].0 {
            Event::Start(Tag::Item) => {
                let item_line = line_offset + byte_offset_to_line(body, events[*idx].1.start);
                *idx += 1;
                let mut checked: Option<bool> = None;
                if *idx < events.len() {
                    if let Event::TaskListMarker(done) = events[*idx].0 {
                        checked = Some(done);
                        *tasks_total += 1;
                        if done {
                            *tasks_done += 1;
                        }
                        *idx += 1;
                    }
                }
                let children =
                    collect_inlines(events, idx, |e| matches!(e, Event::End(TagEnd::Item)));
                items.push(ListItemNode {
                    line: item_line,
                    checked,
                    children,
                    nested: Vec::new(),
                });
            }
            Event::End(TagEnd::List(_)) => {
                *idx += 1;
                break;
            }
            _ => {
                *idx += 1;
            }
        }
    }

    BlockNode::List {
        line,
        ordered,
        start,
        items,
    }
}

/// Parse Markdown into a deterministic JSON AST with outline, Mermaid blocks,
/// source-line mappings, and reading metrics.
pub fn parse_markdown_ast(source: &str) -> DocumentAst {
    let (frontmatter, body_byte_offset, line_offset) = extract_frontmatter(source);
    let body = &source[body_byte_offset..];

    let mut options = Options::empty();
    options.insert(Options::ENABLE_TABLES);
    options.insert(Options::ENABLE_FOOTNOTES);
    options.insert(Options::ENABLE_STRIKETHROUGH);
    options.insert(Options::ENABLE_TASKLISTS);
    options.insert(Options::ENABLE_SMART_PUNCTUATION);

    let events: Vec<(Event<'_>, Range<usize>)> =
        Parser::new_ext(body, options).into_offset_iter().collect();

    let mut blocks: Vec<BlockNode> = Vec::new();
    let mut outline: Vec<OutlineItem> = Vec::new();
    let mut slug_counts: HashMap<String, usize> = HashMap::new();
    let mut footnotes: Vec<FootnoteDef> = Vec::new();
    let mut diagram_count = 0usize;
    let mut table_count = 0usize;
    let mut tasks_total = 0usize;
    let mut tasks_done = 0usize;

    let mut idx = 0;
    while idx < events.len() {
        let (ref event, ref range) = events[idx];
        let line = line_offset + byte_offset_to_line(body, range.start);
        match event {
            Event::Start(Tag::Heading { level, .. }) => {
                let lvl = heading_level_u8(*level);
                idx += 1;
                let children =
                    collect_inlines(&events, &mut idx, |e| matches!(e, Event::End(TagEnd::Heading(_))));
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
                let children =
                    collect_inlines(&events, &mut idx, |e| matches!(e, Event::End(TagEnd::Paragraph)));
                if !children.is_empty() {
                    blocks.push(BlockNode::Paragraph { line, children });
                }
            }
            Event::Start(Tag::CodeBlock(kind)) => {
                let language = match kind {
                    CodeBlockKind::Fenced(lang) => {
                        lang.split_whitespace().next().unwrap_or("").to_lowercase()
                    }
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
                let aligns_owned = aligns.clone();
                table_count += 1;
                idx += 1;
                blocks.push(parse_table_block(&events, &mut idx, &aligns_owned, line));
            }
            Event::Start(Tag::List(start_opt)) => {
                let start_val = *start_opt;
                idx += 1;
                blocks.push(parse_list_block(
                    body,
                    line_offset,
                    &events,
                    &mut idx,
                    start_val,
                    line,
                    &mut tasks_total,
                    &mut tasks_done,
                ));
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
                footnotes.push(FootnoteDef { label: lbl, content });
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

    let words = body.split_whitespace().count();
    let chars = source.chars().count();
    let lines = source.lines().count().max(1);
    let reading_minutes = if words == 0 {
        0
    } else {
        ((words as f64) / WORDS_PER_MINUTE).ceil().max(1.0) as usize
    };

    DocumentAst {
        frontmatter,
        blocks,
        outline,
        stats: DocumentStats {
            words,
            chars,
            lines,
            reading_minutes,
            headings: outline.len(),
            diagrams: diagram_count,
            tables: table_count,
            tasks_total,
            tasks_done,
        },
        engine: "rust-wasm".to_string(),
    }
}
