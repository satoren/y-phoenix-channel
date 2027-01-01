import {
  $getNodeByKey,
  $getRoot,
  $getSelection,
  $isElementNode,
  $isRangeSelection,
  $isTextNode,
  type BaseSelection,
  type EditorState,
  type LexicalEditor,
  type NodeKey,
} from "lexical";

/** The end of the document, if the user has not clicked into it yet */
export function $getSelectionOrEnd() {
  return $getSelection() ?? $getRoot().selectEnd();
}

/**
 * Keeps the offsets of a saved selection at the same place while the document
 * is edited, by this user or by others. Returns a function that stops it.
 */
export function trackSelection(
  editor: LexicalEditor,
  selection: BaseSelection,
) {
  if (!$isRangeSelection(selection)) {
    return () => {};
  }
  return editor.registerUpdateListener(
    ({ prevEditorState, editorState, dirtyLeaves }) => {
      for (const point of [selection.anchor, selection.focus]) {
        const prev = readContent(prevEditorState, point.key);
        const next = readContent(editorState, point.key);
        if (!prev || !next) {
          continue;
        }
        if (
          typeof prev === "string" &&
          typeof next === "string" &&
          point.offset > next.length &&
          prev.startsWith(next)
        ) {
          // A new line or a format splits the text and moves the rest of it
          const rest = prev.slice(next.length);
          const offset = point.offset - next.length;
          const key = [...dirtyLeaves].find((leaf) => {
            const text = readContent(editorState, leaf);
            return (
              typeof text === "string" &&
              text.length >= offset &&
              (rest.startsWith(text) || text.startsWith(rest)) &&
              readContent(prevEditorState, leaf) === null
            );
          });
          if (key) {
            point.key = key;
            point.offset = offset;
            continue;
          }
        }
        point.offset = moveOffset(point.offset, prev, next);
      }
    },
  );
}

/** What the offset of a point counts: characters or children */
function readContent(state: EditorState, key: NodeKey) {
  return state.read(() => {
    const node = $getNodeByKey(key);
    if ($isTextNode(node)) {
      return node.getTextContent();
    }
    return $isElementNode(node) ? node.getChildrenKeys() : null;
  });
}

function moveOffset(
  offset: number,
  prev: ArrayLike<string>,
  next: ArrayLike<string>,
) {
  const shorter = Math.min(prev.length, next.length);
  let start = 0;
  while (start < shorter && prev[start] === next[start]) {
    start++;
  }
  if (offset <= start) {
    return offset;
  }
  let end = 0;
  while (
    end < shorter - start &&
    prev[prev.length - 1 - end] === next[next.length - 1 - end]
  ) {
    end++;
  }
  // Inside of what was replaced, there is no better place than its start
  return offset >= prev.length - end
    ? offset + next.length - prev.length
    : start;
}
