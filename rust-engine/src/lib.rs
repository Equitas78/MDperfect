pub mod ast;
pub mod frontmatter;
mod inline;
pub mod parser;
pub mod sanitize;
pub mod tasks;

use wasm_bindgen::prelude::*;

pub use ast::{
    BlockNode, DocumentAst, DocumentStats, FootnoteDef, FrontmatterEntry, FrontmatterValue,
    InlineNode, ListItemNode, OutlineItem,
};
pub use parser::parse_markdown_ast;
pub use sanitize::{sanitize_css_color, sanitize_href};
pub use tasks::toggle_task_line_in_source;

/// Toggle a Markdown GFM task list item (`[ ]` <-> `[x]`) on a 1-indexed line.
#[wasm_bindgen]
pub fn toggle_task_line(source: &str, target_line: usize) -> String {
    toggle_task_line_in_source(source, target_line)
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
        let md =
            "# Spec\n\n- [ ] Build WASM\n- [x] Design AST\n\n```mermaid\ngraph LR\n  A --> B\n```\n";
        let ast = parse_markdown_ast(md);
        assert_eq!(ast.outline.len(), 1);
        assert_eq!(ast.outline[0].id, "spec");
        assert_eq!(ast.stats.diagrams, 1);
        assert_eq!(ast.stats.tasks_total, 2);
        assert_eq!(ast.stats.tasks_done, 1);
    }

    #[test]
    fn toggles_task_line_only_on_valid_list_items() {
        let md = "- [ ] First\n1. [x] Second\nRegular prose with [ ] brackets";
        assert_eq!(
            toggle_task_line(md, 1),
            "- [x] First\n1. [x] Second\nRegular prose with [ ] brackets"
        );
        assert_eq!(
            toggle_task_line(md, 2),
            "- [ ] First\n1. [ ] Second\nRegular prose with [ ] brackets"
        );
        assert_eq!(toggle_task_line(md, 3), md);
        assert_eq!(toggle_task_line(md, 0), md);
        assert_eq!(toggle_task_line(md, 99), md);
    }

    #[test]
    fn sanitizes_links_and_css_colors() {
        assert_eq!(sanitize_href("javascript:alert(1)"), "#");
        assert_eq!(sanitize_href("https://example.com"), "https://example.com");
        assert_eq!(sanitize_css_color("#2563EB"), Some("#2563EB".to_string()));
        assert_eq!(sanitize_css_color("crimson"), Some("crimson".to_string()));
        assert_eq!(sanitize_css_color("url(https://evil.test)"), None);
    }
}
