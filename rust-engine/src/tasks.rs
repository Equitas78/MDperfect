/// Finds the byte index of the GFM task checkbox (`[ ]` / `[x]` / `[X]`)
/// strictly at the start of a Markdown list item (`- `, `* `, `+ `, or `1. `).
fn find_list_task_marker_pos(line: &str) -> Option<usize> {
    let bytes = line.as_bytes();
    let mut i = 0;

    while i < bytes.len() && (bytes[i] == b' ' || bytes[i] == b'\t') {
        i += 1;
    }
    if i >= bytes.len() {
        return None;
    }

    if matches!(bytes[i], b'-' | b'*' | b'+') {
        i += 1;
    } else if bytes[i].is_ascii_digit() {
        while i < bytes.len() && bytes[i].is_ascii_digit() {
            i += 1;
        }
        if i < bytes.len() && matches!(bytes[i], b'.' | b')') {
            i += 1;
        } else {
            return None;
        }
    } else {
        return None;
    }

    let space_start = i;
    while i < bytes.len() && (bytes[i] == b' ' || bytes[i] == b'\t') {
        i += 1;
    }
    if i == space_start || i + 3 > bytes.len() {
        return None;
    }

    if bytes[i] == b'[' && matches!(bytes[i + 1], b' ' | b'x' | b'X') && bytes[i + 2] == b']' {
        Some(i)
    } else {
        None
    }
}

/// Toggle a Markdown GFM task list item (`[ ]` <-> `[x]`) on a 1-indexed line.
pub fn toggle_task_line_in_source(source: &str, target_line: usize) -> String {
    if target_line == 0 {
        return source.to_string();
    }
    let lines: Vec<&str> = source.split('\n').collect();
    let idx = target_line - 1;
    if idx >= lines.len() {
        return source.to_string();
    }
    let Some(pos) = find_list_task_marker_pos(lines[idx]) else {
        return source.to_string();
    };
    let mut owned: Vec<String> = lines.into_iter().map(|l| l.to_string()).collect();
    let line = &owned[idx];
    let replacement = if line.as_bytes()[pos + 1] == b' ' {
        "[x]"
    } else {
        "[ ]"
    };
    let mut updated = String::with_capacity(line.len());
    updated.push_str(&line[..pos]);
    updated.push_str(replacement);
    updated.push_str(&line[pos + 3..]);
    owned[idx] = updated;
    owned.join("\n")
}
