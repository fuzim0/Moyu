import Image from "@tiptap/extension-image";
import { ReactNodeViewRenderer } from "@tiptap/react";
import { AttachmentImageView } from "../views/AttachmentImageView";

/**
 * Images reference the local attachment store via attachment:<id>.
 * The node view resolves the blob URL asynchronously.
 */
export const AttachmentImage = Image.extend({
  addNodeView() {
    return ReactNodeViewRenderer(AttachmentImageView);
  },
}).configure({
  inline: false,
  allowBase64: true,
  HTMLAttributes: { class: "editor-image" },
});
