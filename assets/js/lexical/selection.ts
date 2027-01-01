import { $getRoot, $getSelection } from "lexical";

/** The end of the document, if the user has not clicked into it yet */
export function $getSelectionOrEnd() {
  return $getSelection() ?? $getRoot().selectEnd();
}
