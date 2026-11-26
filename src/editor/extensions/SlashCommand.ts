import { Extension } from "@tiptap/core";
import Suggestion, { type SuggestionOptions } from "@tiptap/suggestion";
import { useSlashStore, type SlashItem } from "../slashStore";

export interface SlashCommandOptions {
  items: SlashItem[];
  char?: string;
  onClose?: () => void;
}

export const SlashCommand = Extension.create<SlashCommandOptions>({
  name: "slashCommand",

  addOptions() {
    return {
      items: [],
      char: "/",
    };
  },

  addProseMirrorPlugins() {
    const extension = this;
    const options: Omit<SuggestionOptions<SlashItem>, "editor"> = {
      char: this.options.char ?? "/",
      startOfLine: false,
      allowedPrefixes: null,
      allowSpaces: false,
      items: ({ query }) => {
        const q = query.trim().toLowerCase();
        if (!q) return extension.options.items;
        return extension.options.items.filter((item) => {
          const haystack = [item.label, item.hint, ...item.keywords].join(" ").toLowerCase();
          return haystack.includes(q);
        });
      },
      command: ({ editor, range, props }) => {
        props.run(editor, range);
      },
      render: () => ({
        onStart: (props) => {
          const rect = props.clientRect?.();
          useSlashStore.getState().show(props.items as SlashItem[], rect ?? null, props.command as (item: SlashItem) => void);
        },
        onUpdate: (props) => {
          const rect = props.clientRect?.();
          useSlashStore.getState().update(props.items as SlashItem[], rect ?? null);
        },
        onKeyDown: (props) => {
          const store = useSlashStore.getState();
          if (!store.open) return false;
          if (props.event.key === "ArrowDown") {
            props.event.preventDefault();
            store.move(1);
            return true;
          }
          if (props.event.key === "ArrowUp") {
            props.event.preventDefault();
            store.move(-1);
            return true;
          }
          if (props.event.key === "Enter" || props.event.key === "Tab") {
            props.event.preventDefault();
            store.choose();
            return true;
          }
          if (props.event.key === "Escape") {
            props.event.preventDefault();
            store.close();
            return true;
          }
          return false;
        },
        onExit: () => {
          useSlashStore.getState().close();
          extension.options.onClose?.();
        },
      }),
    };
    return [Suggestion({ editor: this.editor, ...options })];
  },
});
