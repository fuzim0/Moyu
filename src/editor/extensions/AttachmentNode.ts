import { mergeAttributes, Node } from "@tiptap/core";
import { ReactNodeViewRenderer } from "@tiptap/react";
import { AttachmentView } from "../views/AttachmentView";

export const AttachmentNode = Node.create({
  name: "attachment",
  group: "block",
  atom: true,
  draggable: true,
  selectable: true,

  addAttributes() {
    return {
      attachmentId: { default: null },
      name: { default: "附件" },
      size: { default: 0 },
      mime: { default: "application/octet-stream" },
    };
  },

  parseHTML() {
    return [
      {
        tag: "div[data-attachment]",
        getAttrs: (element) => {
          const el = element as HTMLElement;
          return {
            attachmentId: el.getAttribute("data-attachment"),
            name: el.getAttribute("data-name") || "附件",
            size: Number(el.getAttribute("data-size") || 0),
            mime: el.getAttribute("data-mime") || "application/octet-stream",
          };
        },
      },
    ];
  },

  renderHTML({ node, HTMLAttributes }) {
    return [
      "div",
      mergeAttributes(HTMLAttributes, {
        "data-attachment": node.attrs.attachmentId,
        "data-name": node.attrs.name,
        "data-size": node.attrs.size,
        "data-mime": node.attrs.mime,
      }),
      String(node.attrs.name ?? "附件"),
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(AttachmentView);
  },
});
