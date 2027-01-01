import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import {
  $deleteTableColumnAtSelection,
  $deleteTableRowAtSelection,
  $findTableNode,
  $getTableCellNodeFromLexicalNode,
  $insertTableColumnAtSelection,
  $insertTableRowAtSelection,
  $isTableSelection,
  type TableNode,
} from "@lexical/table";
import { $getSelection, $isRangeSelection, $setSelection } from "lexical";
import React, { useEffect, useState } from "react";

const ACTIONS: { label: string; $run: () => void }[] = [
  { label: "+ Row", $run: () => $keepSelection($insertTableRowAtSelection) },
  {
    label: "+ Column",
    $run: () => $keepSelection($insertTableColumnAtSelection),
  },
  { label: "Delete row", $run: $deleteTableRowAtSelection },
  { label: "Delete column", $run: $deleteTableColumnAtSelection },
  { label: "Delete table", $run: () => $getSelectedTable()?.remove() },
];

/**
 * Lexical moves the caret into the first new cell, which for a column is in the
 * first row. "Delete row" would then delete another row than the user was in.
 */
function $keepSelection($insert: () => void) {
  const selection = $getSelection()?.clone() ?? null;
  $insert();
  $setSelection(selection);
}

function $getSelectedTable(): TableNode | null {
  const selection = $getSelection();
  if (!$isRangeSelection(selection) && !$isTableSelection(selection)) {
    return null;
  }
  // The actions throw unless both ends are in cells of the same table
  const [anchor, focus] = [selection.anchor, selection.focus].map((point) => {
    const cell = $getTableCellNodeFromLexicalNode(point.getNode());
    return cell && $findTableNode(cell);
  });
  return anchor?.is(focus) ? anchor : null;
}

/** Buttons below the table that the selection is in */
export function TableActions() {
  const [editor] = useLexicalComposerContext();
  const [position, setPosition] = useState<{ top: number; left: number }>();

  useEffect(() => {
    const update = () => {
      const key = editor.getEditorState().read($getSelectedTable)?.getKey();
      const element = key ? editor.getElementByKey(key) : null;
      if (!element) {
        setPosition(undefined);
        return;
      }
      const top = element.offsetTop + element.offsetHeight + 4;
      const left = element.offsetLeft;
      setPosition((prev) =>
        prev?.top === top && prev.left === left ? prev : { top, left },
      );
    };

    // The table also moves when the text wraps differently or an image loads
    const observer = new ResizeObserver(update);
    const removeRootListener = editor.registerRootListener((root, prevRoot) => {
      if (prevRoot) {
        observer.unobserve(prevRoot);
      }
      if (root) {
        observer.observe(root);
      }
    });
    const removeUpdateListener = editor.registerUpdateListener(update);
    return () => {
      removeUpdateListener();
      removeRootListener();
      observer.disconnect();
    };
  }, [editor]);

  if (!position) {
    return null;
  }
  return (
    <div
      className="table-actions"
      role="toolbar"
      aria-label="Table"
      style={position}
    >
      {ACTIONS.map(({ label, $run }) => (
        <button
          key={label}
          type="button"
          // Keeps the focus, and so the selection, in the editor
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => editor.update($run)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
