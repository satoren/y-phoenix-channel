import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { useLexicalNodeSelection } from "@lexical/react/useLexicalNodeSelection";
import { DRAG_DROP_PASTE } from "@lexical/rich-text";
import {
  $insertNodes,
  CLICK_COMMAND,
  COMMAND_PRIORITY_LOW,
  DecoratorNode,
  type DOMConversionMap,
  type DOMExportOutput,
  type NodeKey,
  type SerializedLexicalNode,
  type Spread,
} from "lexical";
import React, { type JSX, useEffect, useRef, useState } from "react";
import { isUploadUrl, showUploadError, uploadImage } from "../upload";
import { $getSelectionOrEnd } from "./selection";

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

/** Uploads the images that are pasted, dropped or chosen in the toolbar */
export function ImagePlugin() {
  const [editor] = useLexicalComposerContext();
  const [pending, setPending] = useState(0);

  useEffect(() => {
    const insertImages = async (files: File[]) => {
      setPending((count) => count + 1);
      try {
        const uploads = await Promise.all(
          files.map((file) => uploadImage(file)),
        );
        editor.update(() => {
          $getSelectionOrEnd();
          $insertNodes(
            uploads.map(({ url }, i) => new ImageNode(url, files[i].name)),
          );
        });
      } catch (error) {
        showUploadError(error);
      } finally {
        setPending((count) => count - 1);
      }
    };

    return editor.registerCommand(
      DRAG_DROP_PASTE,
      (files) => {
        insertImages(files);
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
