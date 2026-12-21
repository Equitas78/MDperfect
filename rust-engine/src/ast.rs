use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(untagged)]
pub enum FrontmatterValue {
    Scalar(String),
    List(Vec<String>),
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FrontmatterEntry {
    pub key: String,
    pub value: FrontmatterValue,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DocumentAst {
    pub frontmatter: Vec<FrontmatterEntry>,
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
    Highlight {
        color: Option<String>,
        background: Option<String>,
        children: Vec<InlineNode>,
    },
    StyledText {
        color: Option<String>,
        background: Option<String>,
        children: Vec<InlineNode>,
    },
    Code { value: String },
    Link {
        href: String,
        title: Option<String>,
        children: Vec<InlineNode>,
    },
    Image {
        src: String,
        alt: String,
        title: Option<String>,
    },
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
