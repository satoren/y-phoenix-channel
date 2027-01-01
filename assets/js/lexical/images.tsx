import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { useLexicalNodeSelection } from "@lexical/react/useLexicalNodeSelection";
import { DRAG_DROP_PASTE } from "@lexical/rich-text";
import {
  $createParagraphNode,
  $getNodeByKey,
  $insertNodes,
  $isElementNode,
  $isRangeSelection,
  $isRootOrShadowRoot,
  $isTextNode,
  type BaseSelection,
  CLICK_COMMAND,
  COMMAND_PRIORITY_LOW,
  DecoratorNode,
  type DOMConversionMap,
  type DOMExportOutput,
  type LexicalNode,
  type NodeKey,
  type SerializedLexicalNode,
  type Spread,
} from "lexical";
import React, { type JSX, useEffect, useRef, useState } from "react";
import { isUploadUrl, showUploadError, uploadImage } from "../upload";
import { $getSelectionOrEnd, trackSelection } from "./selection";

type SerializedImageNode = Spread<
  { src: string; alt: string },
  SerializedLexicalNode
>;

export class ImageNode extends DecoratorNode<JSX.Element> {
  // Collaboration creates the node without arguments and then sets these
  __src: string;
  __alt: string;

  static getType() {
    return "image";
  }

  static clone(node: ImageNode) {
    return new ImageNode(node.__src, node.__alt, node.__key);
  }

  static importJSON({ src, alt }: SerializedImageNode) {
    return new ImageNode(src, alt);
  }

  // Only uploads are shown, so images of other sites are left out
  static importDOM(): DOMConversionMap | null {
    return {
      img: (element) => {
        const { src, alt } = element as HTMLImageElement;
        const url = URL.canParse(src) ? new URL(src) : null;
        if (
          url?.origin !== window.location.origin ||
          !isUploadUrl(url.pathname)
        ) {
          return null;
        }
        return {
          conversion: () => ({ node: new ImageNode(url.pathname, alt) }),
          priority: 0,
        };
      },
    };
  }

  constructor(src = "", alt = "", key?: NodeKey) {
    super(key);
    this.__src = src;
    this.__alt = alt;
  }

  exportJSON(): SerializedImageNode {
    return { ...super.exportJSON(), src: this.__src, alt: this.__alt };
  }

  exportDOM(): DOMExportOutput {
    if (!isUploadUrl(this.__src)) {
      return { element: null };
    }
    const element = document.createElement("img");
    element.src = this.__src;
    element.alt = this.__alt;
    return { element };
  }

  createDOM() {
    const element = document.createElement("span");
    element.className = "editor-image";
    return element;
  }

  updateDOM() {
    return false;
  }

  isInline() {
    return true;
  }

  decorate() {
    return <Image src={this.__src} alt={this.__alt} nodeKey={this.__key} />;
  }
}

function Image({
  src,
  alt,
  nodeKey,
}: {
  src: string;
  alt: string;
  nodeKey: NodeKey;
}) {
  const [editor] = useLexicalComposerContext();
  const [selected, setSelected, clearSelection] =
    useLexicalNodeSelection(nodeKey);
  const ref = useRef<HTMLImageElement>(null);

  useEffect(
    () =>
      editor.registerCommand(
        CLICK_COMMAND,
        (event) => {
          if (event.target !== ref.current) {
            return false;
          }
          if (!event.shiftKey) {
            clearSelection();
          }
          setSelected(true);
          return true;
        },
        COMMAND_PRIORITY_LOW,
      ),
    [editor, setSelected, clearSelection],
  );

  // The URL comes from the document, so another user may have set it
  if (!isUploadUrl(src)) {
    return null;
  }
  return (
    <img
      ref={ref}
      src={src}
      alt={alt}
      draggable={false}
      className={selected ? "selected" : undefined}
    />
  );
}

/**
 * Inserts the images where the selection was when the upload started, even if
 * the user has moved on since.
 */
function $insertImages(images: ImageNode[], start: BaseSelection) {
  const selection = $getSelectionOrEnd();
  if (start.is(selection)) {
    $insertNodes(images);
    return;
  }

  const point = $isRangeSelection(start)
    ? start.isBackward()
      ? start.anchor
      : start.focus
    : null;
  const node = point && $getNodeByKey(point.key);
  if (!point || !node?.isAttached()) {
    // The place is gone. Don't replace what the user has selected instead.
    if ($isRangeSelection(selection)) {
      const { key, offset, type } = selection.focus;
      selection.anchor.set(key, offset, type);
    }
    $insertNodes(images);
    return;
  }

  // Unlike $insertNodes, these leave the caret of the user where it is
  if ($isTextNode(node)) {
    if (point.offset === 0) {
      for (const image of images) {
        node.insertBefore(image);
      }
      return;
    }
    let previous: LexicalNode =
      point.offset < node.getTextContentSize()
        ? node.splitText(point.offset)[0]
        : node;
    for (const image of images) {
      previous.insertAfter(image);
      previous = image;
    }
  } else if ($isElementNode(node)) {
    const added = $isRootOrShadowRoot(node)
      ? [$createParagraphNode().append(...images)]
      : images;
    const next = node.getChildAtIndex(point.offset);
    for (const child of added) {
      if (next) {
        next.insertBefore(child);
      } else {
        node.append(child);
      }
    }
  }
}

/** Uploads the images that are pasted, dropped or chosen in the toolbar */
export function ImagePlugin() {
  const [editor] = useLexicalComposerContext();
  const [pending, setPending] = useState(0);

  useEffect(() => {
    const insertImages = async (files: File[], start: BaseSelection) => {
      const stopTracking = trackSelection(editor, start);
      setPending((count) => count + 1);
      try {
        const uploads = await Promise.all(
          files.map((file) => uploadImage(file)),
        );
        editor.update(() => {
          $insertImages(
            uploads.map(({ url }, i) => new ImageNode(url, files[i].name)),
            start,
          );
        });
      } catch (error) {
        showUploadError(error);
      } finally {
        stopTracking();
        setPending((count) => count - 1);
      }
    };

    return editor.registerCommand(
      DRAG_DROP_PASTE,
      (files) => {
        insertImages(files, $getSelectionOrEnd().clone());
        return true;
      },
      COMMAND_PRIORITY_LOW,
    );
  }, [editor]);

  return (
    <div className="upload-status" role="status">
      {pending > 0 && <span>Uploading image…</span>}
    </div>
  );
}
