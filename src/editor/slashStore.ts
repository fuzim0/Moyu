import { create } from "zustand";

export interface SlashItem {
  id: string;
  label: string;
  hint: string;
  group: string;
  keywords: string[];
  icon: React.ReactNode;
  run: (editor: any, range: { from: number; to: number }) => void;
}

interface SlashMenuState {
  open: boolean;
  items: SlashItem[];
  index: number;
  rect: { left: number; top: number; bottom: number; right: number } | null;
  command: ((item: SlashItem) => void) | null;
  show: (items: SlashItem[], rect: DOMRect | null, command: (item: SlashItem) => void) => void;
  update: (items: SlashItem[], rect: DOMRect | null) => void;
  close: () => void;
  move: (delta: number) => void;
  setIndex: (index: number) => void;
  choose: (index?: number) => void;
}

export const useSlashStore = create<SlashMenuState>()((set, get) => ({
  open: false,
  items: [],
  index: 0,
  rect: null,
  command: null,
  show: (items, rect, command) =>
    set({
      open: true,
      items,
      index: 0,
      rect: rect ? { left: rect.left, top: rect.top, bottom: rect.bottom, right: rect.right } : null,
      command,
    }),
  update: (items, rect) =>
    set((state) => ({
      items,
      index: Math.min(state.index, Math.max(0, items.length - 1)),
      rect: rect ? { left: rect.left, top: rect.top, bottom: rect.bottom, right: rect.right } : state.rect,
    })),
  close: () => set({ open: false, items: [], index: 0, command: null }),
  move: (delta) =>
    set((state) => {
      if (state.items.length === 0) return {};
      return { index: (state.index + delta + state.items.length) % state.items.length };
    }),
  setIndex: (index) => set({ index }),
  choose: (index) => {
    const state = get();
    const item = state.items[index ?? state.index];
    if (!item || !state.command) return;
    state.command(item);
  },
}));
