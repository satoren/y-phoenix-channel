import {
  AbstractComponent,
  type Editor,
  EditorEventType,
  Erase,
  uniteCommands,
  Vec3,
} from "js-draw";

import equal from "fast-deep-equal";
import type * as Y from "yjs";
import type * as awarenessProtocol from "y-protocols/awareness";
import { JsDrawCursor } from "./js-draw-cursor";
import {
  dataUrlToBlob,
  isUploadUrl,
  loadAsDataUrl,
  showUploadError,
  uploadImage,
} from "../upload";

type JsDrawSerializedElement = {
  data: string | number | unknown[] | Record<string, unknown>;
  id: string;
  loadSaveData: unknown;
  name: string;
  zIndex: number;
};

const getSrc = ({ data }: JsDrawSerializedElement): unknown =>
  typeof data === "object" && "src" in data ? data.src : undefined;

const withSrc = (
  element: JsDrawSerializedElement,
  src: string,
): JsDrawSerializedElement => ({
  ...element,
  data: { ...(element.data as Record<string, unknown>), src },
});

/**
 * The editor holds the images as data URLs, as it needs them to export the drawing,
 * and the document holds the URLs they were uploaded to.
 */
export class JsDrawBinding {
  /** The upload URLs by data URL. Undefined while uploading, or when that failed. */
  #uploadUrls: Map<string, string | undefined> = new Map();
  /** The data URLs by upload URL */
  #dataUrls: Map<string, string> = new Map();
  /** Elements of the document that are not in the editor yet */
  #loading: Set<string> = new Set();

  yElements: Y.Map<JsDrawSerializedElement>;
  editor: Editor;
  awareness?: awarenessProtocol.Awareness;
  undoManager?: Y.UndoManager;

  subscriptions: (() => void)[] = [];

  constructor(
    ymap: Y.Map<JsDrawSerializedElement>,
    editor: Editor,
    awareness?: awarenessProtocol.Awareness,
    cursorDrawer?: JsDrawCursor,
  ) {
    this.editor = editor;
    this.yElements = ymap;

    if (awareness) {
      this.setupAwareness(awareness, cursorDrawer);
    }

    this.subscriptions.push(
      editor.notifier.on(EditorEventType.CommandDone, (e) => {
        setTimeout(() => {
          try {
            this.syncToYjs();
          } catch (e) {
            console.error(e);
            this.yElements.clear();
          }
        }, 0);
      }).remove,
    );
    this.subscriptions.push(
      editor.notifier.on(EditorEventType.CommandUndone, (e) => {
        setTimeout(() => {
          try {
            this.syncToYjs();
          } catch (e) {
            console.error(e);
            this.yElements.clear();
          }
        }, 0);
      }).remove,
    );
    ymap.observe((events, txn) => {
      if (txn.origin === this) {
        return;
      }
      const commands = [...events.changes.keys.entries()]
        .flatMap(([key, event]) => {
          if (event.action === "add" || event.action === "update") {
            return this.#updateElement(key);
          }
          if (event.action === "delete") {
            this.#loading.delete(key);
            const element = this.editor.image.lookupElement(key);
            if (element) {
              return [new Erase([element])];
            }
          }
          return [];
        })
        .filter((command) => command != null);
      editor.dispatch(uniteCommands(commands));
    });
  }

  /** The commands that bring an element of the editor to what the document holds */
  #updateElement(id: string) {
    let data = this.yElements.get(id);
    if (!data) {
      return [];
    }
    const src = getSrc(data);
    if (isUploadUrl(src)) {
      const dataUrl = this.#dataUrls.get(src);
      if (!dataUrl) {
        this.#loadImage(id, src);
        return [];
      }
      data = withSrc(data, dataUrl);
    }
    this.#loading.delete(id);

    const element = this.editor.image.lookupElement(id);
    if (equal(data, element?.serialize())) {
      return [];
    }
    const add = this.editor.image.addElement(
      AbstractComponent.deserialize(data),
    );
    return element ? [new Erase([element]), add] : [add];
  }

  async #loadImage(id: string, url: string) {
    this.#loading.add(id);
    try {
      const dataUrl = await loadAsDataUrl(url);
      // The editor draws an image just once, so it has to be decoded by then
      const image = new Image();
      image.src = dataUrl;
      await image.decode();

      this.#dataUrls.set(url, dataUrl);
      this.#uploadUrls.set(dataUrl, url);
      // Unless it was deleted meanwhile
      if (this.#loading.has(id)) {
        const commands = this.#updateElement(id);
        if (commands.length > 0) {
          this.editor.dispatch(uniteCommands(commands));
        }
      }
    } catch (error) {
      // Stays in #loading, so that it is not deleted from the document
      console.error(error);
    }
  }

  /** What the document should hold for an element, or null if it is not uploaded yet */
  #toStored(element: JsDrawSerializedElement): JsDrawSerializedElement | null {
    const src = getSrc(element);
    if (typeof src !== "string" || !src.startsWith("data:")) {
      return element;
    }
    const url = this.#uploadUrls.get(src);
    if (url) {
      return withSrc(element, url);
    }
    // From before images were uploaded
    const stored = this.yElements.get(element.id);
    if (stored && getSrc(stored) === src) {
      return element;
    }
    this.#uploadImage(src);
    return null;
  }

  async #uploadImage(dataUrl: string) {
    if (this.#uploadUrls.has(dataUrl)) {
      return;
    }
    this.#uploadUrls.set(dataUrl, undefined);
    try {
      // The editor draws images in their original size, so they cannot be resized
      const { url } = await uploadImage(await dataUrlToBlob(dataUrl), {
        resize: false,
      });
      this.#uploadUrls.set(dataUrl, url);
      this.#dataUrls.set(url, dataUrl);
      this.syncToYjs();
    } catch (error) {
      showUploadError(error);
    }
  }

  setupAwareness(
    awareness: awarenessProtocol.Awareness,
    cursorCanvas?: JsDrawCursor,
  ) {
    if (cursorCanvas) {
      cursorCanvas.addCursorChange((pos) => {
        awareness.setLocalStateField("cursor", pos);
      });

      awareness.on(
        "change",
        ({
          added,
          updated,
          removed,
        }: {
          added: number[];
          updated: number[];
          removed: number[];
        }) => {
          for (const id of added) {
            if (id === awareness.clientID) {
              continue;
            }
            const cursor = awareness.getStates().get(id);
            if (cursor) {
              const { cursor: pos, user } = cursor;
              if (pos) {
                cursorCanvas.updateCursor(id, { ...pos, ...user });
              }
            }
          }
          for (const id of updated) {
            if (id === awareness.clientID) {
              continue;
            }
            const cursor = awareness.getStates().get(id);
            if (cursor) {
              const { cursor: pos, user } = cursor;
              if (pos) {
                cursorCanvas.updateCursor(id, { ...pos, ...user });
              }
            }
          }
          for (const id of removed) {
            if (id === awareness.clientID) {
              continue;
            }
            cursorCanvas.removeCursor(id);
          }
        },
      );
    }
  }

  syncToYjs() {
    const editor = this.editor;
    const yElements = this.yElements;
    const elements = editor.image.getAllElements();
    const elementsIds = elements.map((element) => element.getId());
    const serializeElements = elements
      .map((element) => this.#toStored(element.serialize()))
      .filter((element) => element != null);
    const added = serializeElements.filter(
      (element) => !yElements.has(element.id),
    );
    const deleted = [...yElements.keys()].filter(
      (id) => !elementsIds.includes(id) && !this.#loading.has(id),
    );
    const changed = serializeElements.filter((element) => {
      const data = yElements.get(element.id);

      return !equal(data, element);
    });

    if (added.length === 0 && deleted.length === 0 && changed.length === 0) {
      return;
    }

    yElements.doc?.transact(() => {
      for (const element of added) {
        const data = element;
        yElements.set(data.id, data);
      }
      for (const id of deleted) {
        yElements.delete(id);
      }
      for (const element of changed) {
        yElements.set(element.id, element);
      }
    }, this);
  }
}
