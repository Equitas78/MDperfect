use pulldown_cmark::{Event, Tag, TagEnd};
use std::ops::Range;

use crate::ast::InlineNode;
use crate::sanitize::sanitize_href;

pub fn flatten_inline_text(nodes: &[InlineNode]) -> String {
    let mut out = String::new();
    for node in nodes {
        match node {
            InlineNode::Text { value } | InlineNode::Code { value } => out.push_str(value),
            InlineNode::Strong { children }
            | InlineNode::Emphasis { children }
            | InlineNode::Strikethrough { children }
            | InlineNode::Highlight { children, .. }
            | InlineNode::StyledText { children, .. }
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

pub fn collect_inlines<F>(
    events: &[(Event<'_>, Range<usize>)],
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
                let children =
                    collect_inlines(events, idx, |e| matches!(e, Event::End(TagEnd::Strong)));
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
                let title_opt = (!title.is_empty()).then(|| title.to_string());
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
                let title_opt = (!title.is_empty()).then(|| title.to_string());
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
