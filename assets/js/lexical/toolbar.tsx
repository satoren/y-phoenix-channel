import { $createCodeNode, $isCodeNode } from "@lexical/code-core";
import { $createHorizontalRuleNode } from "@lexical/extension";
import {
  $createLinkNode,
  $isLinkNode,
  $toggleLink,
  type LinkNode,
} from "@lexical/link";
import {
  $isListNode,
  INSERT_CHECK_LIST_COMMAND,
  INSERT_ORDERED_LIST_COMMAND,
  INSERT_UNORDERED_LIST_COMMAND,
  ListNode,
  REMOVE_LIST_COMMAND,
} from "@lexical/list";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import {
  $createHeadingNode,
  $createQuoteNode,
  $isHeadingNode,
  $isQuoteNode,
  DRAG_DROP_PASTE,
  type HeadingTagType,
} from "@lexical/rich-text";
import { $setBlocksType } from "@lexical/selection";
import { $findTableNode, INSERT_TABLE_COMMAND } from "@lexical/table";
import {
  $findMatchingParent,
  $getNearestNodeOfType,
  $insertNodeToNearestRoot,
  IS_APPLE,
  mergeRegister,
} from "@lexical/utils";
import {
  $createParagraphNode,
  $createTextNode,
  $getSelection,
  $isElementNode,
  $isRangeSelection,
  $isRootOrShadowRoot,
  CAN_REDO_COMMAND,
  CAN_UNDO_COMMAND,
  COMMAND_PRIORITY_LOW,
  type ElementFormatType,
  FORMAT_ELEMENT_COMMAND,
  FORMAT_TEXT_COMMAND,
  KEY_DOWN_COMMAND,
  type LexicalCommand,
  type NodeKey,
  REDO_COMMAND,
  type RangeSelection,
  type TextFormatType,
  UNDO_COMMAND,
} from "lexical";
import React, { useEffect, useRef, useState } from "react";
import { IMAGE_TYPES } from "../upload";
import { Icon, type IconName } from "./icons";
import { $getSelectionOrEnd } from "./selection";

const BLOCK_LABELS = {
  paragraph: "Text",
  h1: "Heading 1",
  h2: "Heading 2",
  h3: "Heading 3",
  bullet: "Bulleted list",
  number: "Numbered list",
  check: "Checklist",
  quote: "Quote",
  code: "Code block",
};
type BlockType = keyof typeof BLOCK_LABELS;

const LIST_COMMANDS = {
  bullet: INSERT_UNORDERED_LIST_COMMAND,
  number: INSERT_ORDERED_LIST_COMMAND,
  check: INSERT_CHECK_LIST_COMMAND,
};
type ListType = keyof typeof LIST_COMMANDS;

const MOD = IS_APPLE ? "⌘" : "Ctrl+";

const TEXT_FORMATS: { format: TextFormatType & IconName; label: string }[] = [
  { format: "bold", label: `Bold (${MOD}B)` },
  { format: "italic", label: `Italic (${MOD}I)` },
  { format: "underline", label: `Underline (${MOD}U)` },
  { format: "strikethrough", label: "Strikethrough" },
  { format: "code", label: "Inline code" },
  { format: "highlight", label: "Highlight" },
];

const ALIGNMENTS = ["left", "center", "right"] as const;

type ToolbarState = {
  block: BlockType;
  formats: TextFormatType[];
  align: ElementFormatType;
  link: { key: NodeKey; url: string } | null;
  inTable: boolean;
};

const INITIAL_STATE: ToolbarState = {
  block: "paragraph",
  formats: [],
  align: "left",
  link: null,
  inTable: false,
};

function $getSelectedLink(selection: RangeSelection): LinkNode | null {
  return $findMatchingParent(selection.focus.getNode(), $isLinkNode);
}

function $readToolbarState(): ToolbarState | null {
  const selection = $getSelection();
  if (!$isRangeSelection(selection)) {
    return null;
  }

  const anchor = selection.anchor.getNode();
  const top = $findMatchingParent(anchor, (node) => {
    const parent = node.getParent();
    return parent !== null && $isRootOrShadowRoot(parent);
  });

  let block: BlockType = "paragraph";
  if ($isListNode(top)) {
    // Lists can be nested, and the innermost one is what the user sees
    block = ($getNearestNodeOfType(anchor, ListNode) ?? top).getListType();
  } else if ($isHeadingNode(top)) {
    const tag = top.getTag();
    block = tag in BLOCK_LABELS ? (tag as BlockType) : "h3";
  } else if ($isQuoteNode(top)) {
    block = "quote";
  } else if ($isCodeNode(top)) {
    block = "code";
  }

  // FORMAT_ELEMENT_COMMAND aligns the nearest block, e.g. the item of a list
  const aligned = $findMatchingParent(
    anchor,
    (node) => $isElementNode(node) && !node.isInline(),
  );

  const link = $getSelectedLink(selection);

  return {
    block,
    formats: TEXT_FORMATS.map(({ format }) => format).filter((format) =>
      selection.hasFormat(format),
    ),
    align: ($isElementNode(aligned) && aligned.getFormatType()) || "left",
    link: link && { key: link.getKey(), url: link.getURL() },
    inTable: $findTableNode(anchor) !== null,
  };
}

function $setBlock(type: Exclude<BlockType, ListType>) {
  const selection = $getSelectionOrEnd();
  if (!$isRangeSelection(selection)) {
    return;
  }
  if (type === "code" && !selection.isCollapsed()) {
    // One code block for the whole selection, not one for each line
    const text = selection.getTextContent();
    const code = $createCodeNode();
    selection.insertNodes([code]);
    code.select().insertRawText(text);
    return;
  }
  $setBlocksType(selection, () => {
    switch (type) {
      case "paragraph":
        return $createParagraphNode();
      case "quote":
        return $createQuoteNode();
      case "code":
        return $createCodeNode();
      default:
        return $createHeadingNode(type as HeadingTagType);
    }
  });
}

function normalizeUrl(input: string): string | null {
  const url = input.trim();
  if (!url) {
    return null;
  }
  if (/^(https?:\/\/|mailto:|tel:|sms:)/i.test(url)) {
    return url;
  }
  return /^[^\s@/]+@[^\s@/]+$/.test(url) ? `mailto:${url}` : `https://${url}`;
}

/** The URL comes from the document, so another user may have set it */
function isSafeUrl(url: string) {
  return /^(https?:\/\/|mailto:|tel:|sms:)/i.test(url);
}

function ToolbarButton({
  icon,
  label,
  active,
  disabled,
  onClick,
}: {
  icon: IconName;
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="toolbar-button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      // Keeps the focus, and so the selection, in the editor
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
    >
      <Icon name={icon} />
    </button>
  );
}

function LinkForm({
  link,
  onClose,
}: {
  link: ToolbarState["link"];
  onClose: () => void;
}) {
  const [editor] = useLexicalComposerContext();
  const url = link?.url ?? null;
  const [value, setValue] = useState(url ?? "");

  // What was typed for one link must not be applied to another
  const key = link?.key;
  const [initialKey] = useState(key);
  useEffect(() => {
    if (key !== initialKey) {
      onClose();
    }
  }, [key, initialKey, onClose]);

  const close = () => {
    onClose();
    editor.focus();
  };

  const apply = (href: string | null) => {
    editor.update(() => {
      const selection = $getSelectionOrEnd();
      if (!$isRangeSelection(selection)) {
        return;
      }
      const link = $getSelectedLink(selection);
      if (link && selection.isCollapsed()) {
        // Without a selection, the whole link is meant
        link.select(0, link.getChildrenSize());
        $toggleLink(href);
      } else if (href && selection.isCollapsed()) {
        selection.insertNodes([
          $createLinkNode(href).append($createTextNode(value.trim())),
        ]);
      } else {
        $toggleLink(href);
      }
    });
    close();
  };

  return (
    <form
      className="link-form"
      onSubmit={(event) => {
        event.preventDefault();
        const href = normalizeUrl(value);
        if (href || url) {
          apply(href);
        }
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          close();
        }
      }}
    >
      <input
        autoFocus
        type="text"
        inputMode="url"
        aria-label="Link URL"
        placeholder="Paste or type a link"
        value={value}
        onChange={(event) => setValue(event.target.value)}
      />
      <button type="submit" className="primary">
        Apply
      </button>
      {url && isSafeUrl(url) && (
        <a href={url} target="_blank" rel="noopener noreferrer">
          Open
        </a>
      )}
      {url && (
        <button type="button" onClick={() => apply(null)}>
          Remove
        </button>
      )}
    </form>
  );
}

export function Toolbar() {
  const [editor] = useLexicalComposerContext();
  const [state, setState] = useState(INITIAL_STATE);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(
    () =>
      mergeRegister(
        editor.registerUpdateListener(({ editorState }) => {
          const next = editorState.read($readToolbarState);
          if (next) {
            setState(next);
          }
        }),
        editor.registerCommand(
          CAN_UNDO_COMMAND,
          (value) => {
            setCanUndo(value);
            return false;
          },
          COMMAND_PRIORITY_LOW,
        ),
        editor.registerCommand(
          CAN_REDO_COMMAND,
          (value) => {
            setCanRedo(value);
            return false;
          },
          COMMAND_PRIORITY_LOW,
        ),
        editor.registerCommand(
          KEY_DOWN_COMMAND,
          (event) => {
            const mod = IS_APPLE ? event.metaKey : event.ctrlKey;
            if (
              !mod ||
              event.shiftKey ||
              event.altKey ||
              event.key.toLowerCase() !== "k"
            ) {
              return false;
            }
            event.preventDefault();
            setLinkOpen(true);
            return true;
          },
          COMMAND_PRIORITY_LOW,
        ),
      ),
    [editor],
  );

  /** For the commands that do nothing without a selection */
  const dispatch = <T,>(command: LexicalCommand<T>, payload: T) => {
    editor.update(() => {
      $getSelectionOrEnd();
      editor.dispatchCommand(command, payload);
    });
  };

  const setBlock = (type: BlockType) => {
    if (type in LIST_COMMANDS) {
      dispatch(LIST_COMMANDS[type as ListType], undefined);
    } else {
      editor.update(() => $setBlock(type as Exclude<BlockType, ListType>));
    }
    editor.focus();
  };

  const toggleList = (type: ListType) => {
    if (state.block === type) {
      editor.dispatchCommand(REMOVE_LIST_COMMAND, undefined);
    } else {
      setBlock(type);
    }
  };

  return (
    <div className="toolbar">
      <div className="toolbar-buttons" role="toolbar" aria-label="Formatting">
        <div className="toolbar-group">
          <ToolbarButton
            icon="undo"
            label={`Undo (${MOD}Z)`}
            disabled={!canUndo}
            onClick={() => editor.dispatchCommand(UNDO_COMMAND, undefined)}
          />
          <ToolbarButton
            icon="redo"
            label={`Redo (${IS_APPLE ? "⇧⌘Z" : "Ctrl+Y"})`}
            disabled={!canRedo}
            onClick={() => editor.dispatchCommand(REDO_COMMAND, undefined)}
          />
        </div>

        <div className="toolbar-group">
          <select
            className="block-select"
            aria-label="Block type"
            value={state.block}
            onChange={(event) => setBlock(event.target.value as BlockType)}
          >
            {Object.entries(BLOCK_LABELS).map(([type, label]) => (
              <option key={type} value={type}>
                {label}
              </option>
            ))}
          </select>
        </div>

        <div className="toolbar-group">
          {TEXT_FORMATS.map(({ format, label }) => (
            <ToolbarButton
              key={format}
              icon={format}
              label={label}
              active={state.formats.includes(format)}
              onClick={() => dispatch(FORMAT_TEXT_COMMAND, format)}
            />
          ))}
          <ToolbarButton
            icon="link"
            label={`Link (${MOD}K)`}
            active={state.link !== null}
            onClick={() => setLinkOpen((open) => !open)}
          />
        </div>

        <div className="toolbar-group">
          {(Object.keys(LIST_COMMANDS) as ListType[]).map((type) => (
            <ToolbarButton
              key={type}
              icon={type}
              label={BLOCK_LABELS[type]}
              active={state.block === type}
              onClick={() => toggleList(type)}
            />
          ))}
        </div>

        <div className="toolbar-group">
          {ALIGNMENTS.map((align) => (
            <ToolbarButton
              key={align}
              icon={align}
              label={`Align ${align}`}
              active={state.align === align}
              onClick={() => dispatch(FORMAT_ELEMENT_COMMAND, align)}
            />
          ))}
        </div>

        <div className="toolbar-group">
          <ToolbarButton
            icon="image"
            label="Image"
            onClick={() => fileInput.current?.click()}
          />
          <input
            ref={fileInput}
            type="file"
            accept={IMAGE_TYPES.join(",")}
            multiple
            hidden
            onChange={(event) => {
              const files = Array.from(event.target.files ?? []);
              // Lets the same file be chosen again
              event.target.value = "";
              if (files.length > 0) {
                editor.dispatchCommand(DRAG_DROP_PASTE, files);
              }
            }}
          />
          <ToolbarButton
            icon="table"
            label="Table"
            // Lexical does not support tables inside of tables
            disabled={state.inTable}
            onClick={() =>
              dispatch(INSERT_TABLE_COMMAND, {
                rows: "3",
                columns: "3",
                includeHeaders: { rows: true, columns: false },
              })
            }
          />
          <ToolbarButton
            icon="rule"
            label="Horizontal line"
            onClick={() =>
              editor.update(() => {
                $getSelectionOrEnd();
                $insertNodeToNearestRoot($createHorizontalRuleNode());
              })
            }
          />
        </div>
      </div>

      {linkOpen && (
        <LinkForm link={state.link} onClose={() => setLinkOpen(false)} />
      )}
    </div>
  );
}
