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
  type LexicalNode,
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
  return editor.registerUpdateListener(({ prevEditorState, editorState }) => {
    for (const point of [selection.anchor, selection.focus]) {
      const prev = readContent(prevEditorState, point.key);
      const next = readContent(editorState, point.key);
      if (!prev || !next) {
        continue;
      }
      const moved =
        typeof prev === "string" &&
        typeof next === "string" &&
        point.offset > next.length &&
        prev.startsWith(next) &&
        findSplitText(
          prevEditorState,
          editorState,
          point.key,
          prev.slice(next.length),
          point.offset - next.length,
        );
      if (moved) {
        point.key = moved.key;
        point.offset = moved.offset;
      } else {
        point.offset = moveOffset(point.offset, prev, next);
      }
    }
  });
}

/**
 * A new line or a format splits a text and moves the rest of it into new nodes
 * that follow it. Finds the one that the offset into the rest is in.
 */
function findSplitText(
  prevState: EditorState,
  state: EditorState,
  key: NodeKey,
  rest: string,
  offset: number,
) {
  return state.read(() => {
    let node = $nextLeaf($getNodeByKey(key));
    while (node && !prevState._nodeMap.has(node.getKey())) {
      if ($isTextNode(node)) {
        const text = node.getTextContent();
        if (offset <= text.length) {
          return rest.startsWith(text) || text.startsWith(rest)
            ? { key: node.getKey(), offset }
            : null;
        }
        if (!rest.startsWith(text)) {
          return null;
        }
        rest = rest.slice(text.length);
        offset -= text.length;
      }
      node = $nextLeaf(node);
    }
    return null;
  });
}

/** The leaf that follows in the document, also in another block */
function $nextLeaf(node: LexicalNode | null): LexicalNode | null {
  let next: LexicalNode | null = null;
  while (node && !next) {
    next = node.getNextSibling();
    node = node.getParent();
  }
  while ($isElementNode(next)) {
    const child: LexicalNode | null = next.getFirstChild();
    if (!child) {
      break;
    }
    next = child;
  }
  return next;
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
