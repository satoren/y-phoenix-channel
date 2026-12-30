import "../sentry";
import Quill, { Delta, type Range } from "quill";
import QuillCursors from "quill-cursors";

import * as Y from "yjs";
import { QuillBinding } from "y-quill";
import { IndexeddbPersistence } from "y-indexeddb";

import { Socket } from "phoenix";
import { PhoenixChannelProvider } from "y-phoenix-channel";
import { generateUsername } from "friendly-username-generator";
import { IMAGE_TYPES, showUploadError, uploadImage } from "../upload";

Quill.register("modules/cursors", QuillCursors);
const socket = new Socket("/socket");
socket.connect();

const ydoc = new Y.Doc();

const docname = `quill:${new URLSearchParams(window.location.search).get("docname") ?? "quill"}`;

const provider = new PhoenixChannelProvider(
  socket,
  `y_doc_room:${docname}`,
  ydoc,
);
const persistence = new IndexeddbPersistence(docname, ydoc);

const usercolors = [
  "#30bced",
  "#6eeb83",
  "#ffbc42",
  "#ecd444",
  "#ee6352",
  "#9ac2c9",
  "#8acb88",
  "#1be7ff",
];
const myColor = usercolors[Math.floor(Math.random() * usercolors.length)];
provider.awareness.setLocalStateField("user", {
  name: generateUsername(),
  color: myColor,
});

const toolbarOptions = [
  ["bold", "italic", "underline", "strike"],
  ["blockquote", "code-block"],
  ["link", "image", "video", "formula"],
  [{ list: "ordered" }, { list: "bullet" }, { list: "check" }],
  [{ script: "sub" }, { script: "super" }],
  [{ indent: "-1" }, { indent: "+1" }],
  [{ direction: "rtl" }],
  [{ header: [1, 2, 3, 4, 5, 6, false] }],
  [{ color: [] }, { background: [] }],
  [{ font: [] }],
  [{ align: [] }],
  ["clean"],
];

// Used by the image button, paste and drop. The default one inserts data URLs.
async function insertImages(this: { quill: Quill }, range: Range, files: File[]) {
  const { quill } = this;
  // The text may change while the images are uploaded
  let { index } = range;
  const followIndex = (delta: Delta) => {
    index = delta.transformPosition(index);
  };

  quill.deleteText(range, "user");
  quill.on("text-change", followIndex);
  try {
    const images = await Promise.all(files.map((file) => uploadImage(file)));
    const update = images.reduce(
      (delta, { url }) => delta.insert({ image: url }),
      new Delta().retain(index),
    );
    quill.off("text-change", followIndex);
    quill.updateContents(update, "user");
    quill.setSelection(index + images.length, "silent");
  } catch (error) {
    showUploadError(error);
  } finally {
    quill.off("text-change", followIndex);
  }
}

const quill = new Quill("#editor", {
  modules: {
    uploader: { mimetypes: IMAGE_TYPES, handler: insertImages },
    cursors: true,
    toolbar: toolbarOptions,
  },
  theme: "snow",
});

const binding = new QuillBinding(
  ydoc.getText("quill"),
  quill,
  provider.awareness,
);
