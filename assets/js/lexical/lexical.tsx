import { reactRootOptions } from "../sentry";
import { CodeNode } from "@lexical/code-core";
import { HorizontalRuleNode } from "@lexical/extension";
import { LinkNode } from "@lexical/link";
import { ListItemNode, ListNode } from "@lexical/list";
import { CheckListPlugin } from "@lexical/react/LexicalCheckListPlugin";
import { LexicalCollaboration } from "@lexical/react/LexicalCollaborationContext";
import { CollaborationPlugin } from "@lexical/react/LexicalCollaborationPlugin";
import { LexicalComposer } from "@lexical/react/LexicalComposer";
import { ContentEditable } from "@lexical/react/LexicalContentEditable";
import { LexicalErrorBoundary } from "@lexical/react/LexicalErrorBoundary";
import { LinkPlugin } from "@lexical/react/LexicalLinkPlugin";
import { ListPlugin } from "@lexical/react/LexicalListPlugin";
import { MarkdownShortcutPlugin } from "@lexical/react/LexicalMarkdownShortcutPlugin";
import { RichTextPlugin } from "@lexical/react/LexicalRichTextPlugin";
import { SelectionAlwaysOnDisplay } from "@lexical/react/LexicalSelectionAlwaysOnDisplay";
import { TabIndentationPlugin } from "@lexical/react/LexicalTabIndentationPlugin";
import { TablePlugin } from "@lexical/react/LexicalTablePlugin";
import { HeadingNode, QuoteNode } from "@lexical/rich-text";
import { TableCellNode, TableNode, TableRowNode } from "@lexical/table";
import type { Provider } from "@lexical/yjs";
import { generateUsername } from "friendly-username-generator";
import type { EditorThemeClasses } from "lexical";
import { Socket } from "phoenix";
import React, { useCallback, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { PhoenixChannelProvider } from "y-phoenix-channel";
import * as Y from "yjs";
import { ImageNode, ImagePlugin } from "./images";
import "./lexical.scss";
import { Presence } from "./presence";
import { TableActions } from "./table-actions";
import { Toolbar } from "./toolbar";

const socket = new Socket("/socket");
socket.connect();
const title =
  new URLSearchParams(window.location.search).get("docname") ?? "lexical";
const docname = `lexical:${title}`;

// Dark enough for the white text of the names
const userColors = [
  "#2563eb",
  "#059669",
  "#d97706",
  "#dc2626",
  "#7c3aed",
  "#db2777",
  "#0891b2",
  "#4d7c0f",
];
const username = generateUsername();
const userColor = userColors[Math.floor(Math.random() * userColors.length)];

const theme: EditorThemeClasses = {
  paragraph: "editor-paragraph",
  heading: { h1: "editor-h1", h2: "editor-h2", h3: "editor-h3" },
  quote: "editor-quote",
  code: "editor-code",
  link: "editor-link",
  hr: "editor-hr",
  table: "editor-table",
  tableScrollableWrapper: "editor-table-wrapper",
  tableCell: "editor-cell",
  tableCellHeader: "editor-cell-header",
  tableCellSelected: "editor-cell-selected",
  tableSelection: "editor-table-selection",
  list: {
    ul: "editor-ul",
    ol: "editor-ol",
    checklist: "editor-checklist",
    listitem: "editor-li",
    listitemChecked: "editor-li-checked",
    listitemUnchecked: "editor-li-unchecked",
    nested: { listitem: "editor-li-nested" },
  },
  text: {
    bold: "editor-bold",
    italic: "editor-italic",
    underline: "editor-underline",
    strikethrough: "editor-strikethrough",
    underlineStrikethrough: "editor-underline-strikethrough",
    code: "editor-text-code",
    highlight: "editor-highlight",
  },
};

function getDocFromMap(id: string, yjsDocMap: Map<string, Y.Doc>): Y.Doc {
  let doc = yjsDocMap.get(id);

  if (doc === undefined) {
    doc = new Y.Doc();
    yjsDocMap.set(id, doc);
  } else {
    doc.load();
  }

  return doc;
}

function Editor() {
  const [provider, setProvider] = useState<PhoenixChannelProvider>();
  const bodyRef = useRef<HTMLDivElement>(null);

  const initialConfig = {
    editorState: null,
    namespace: "Demo",
    nodes: [
      HeadingNode,
      QuoteNode,
      ListNode,
      ListItemNode,
      LinkNode,
      CodeNode,
      HorizontalRuleNode,
      ImageNode,
      TableNode,
      TableRowNode,
      TableCellNode,
    ],
    onError: (error: Error) => {
      throw error;
    },
    theme,
  };

  const providerFactory = useCallback(
    (id: string, yjsDocMap: Map<string, Y.Doc>): Provider => {
      const doc = getDocFromMap(id, yjsDocMap);
      const provider = new PhoenixChannelProvider(
        socket,
        `y_doc_room:${docname}`,
        doc,
        { connect: false },
      );
      setProvider(provider);
      return provider;
    },
    [],
  );

  return (
    <LexicalComposer initialConfig={initialConfig}>
      <div className="editor-shell">
        <header className="editor-header">
          <h1>{title}</h1>
          {provider && <Presence provider={provider} />}
        </header>
        <div className="editor-card">
          <Toolbar />
          <div className="editor-body" ref={bodyRef}>
            <RichTextPlugin
              contentEditable={
                <ContentEditable
                  className="editor-input"
                  aria-label="Document"
                  aria-placeholder="Write something, or type # for a heading…"
                  placeholder={
                    <div className="editor-placeholder">
                      Write something, or type # for a heading…
                    </div>
                  }
                />
              }
              ErrorBoundary={LexicalErrorBoundary}
            />
            <TableActions />
          </div>
        </div>
      </div>
      <ImagePlugin />
      <TablePlugin hasHorizontalScroll />
      <ListPlugin />
      <CheckListPlugin />
      <LinkPlugin />
      <TabIndentationPlugin />
      <MarkdownShortcutPlugin />
      <SelectionAlwaysOnDisplay />
      {/* Has its own history, which only undoes the changes of the local user */}
      <CollaborationPlugin
        id="lexical/react-rich-collab"
        providerFactory={providerFactory}
        shouldBootstrap={true}
        username={username}
        cursorColor={userColor}
        cursorsContainerRef={bodyRef}
      />
    </LexicalComposer>
  );
}

export default function App() {
  return (
    <LexicalCollaboration>
      <Editor />
    </LexicalCollaboration>
  );
}

const domNode = document.getElementById("root");
if (!domNode) {
  throw new Error("root element not found");
}

const root = createRoot(domNode, reactRootOptions);
root.render(<App />);
