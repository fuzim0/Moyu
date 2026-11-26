import { useAppStore } from "../state/store";
import { Modal } from "./ui/Modal";

export const SHORTCUT_GROUPS = [
  {
    title: "页面与导航",
    items: [
      ["Ctrl / ⌘ + K", "全局搜索"],
      ["Ctrl / ⌘ + N", "新建页面"],
      ["Ctrl / ⌘ + S", "立即保存"],
      ["Ctrl / ⌘ + \\", "收起 / 展开侧边栏"],
      ["Ctrl / ⌘ + ,", "打开设置"],
      ["Ctrl / ⌘ + Shift + /", "快捷键帮助"],
    ],
  },
  {
    title: "文本格式",
    items: [
      ["Ctrl / ⌘ + B", "加粗"],
      ["Ctrl / ⌘ + I", "斜体"],
      ["Ctrl / ⌘ + U", "下划线"],
      ["Ctrl / ⌘ + Z", "撤销"],
      ["Ctrl / ⌘ + Shift + Z", "重做"],
      ["Ctrl / ⌘ + Shift + 7 / 8 / 9", "有序 / 无序 / 待办列表"],
      ["Ctrl / ⌘ + Alt + 1 / 2 / 3", "一级 / 二级 / 三级标题"],
    ],
  },
  {
    title: "块操作",
    items: [
      ["/", "呼出块类型菜单"],
      ["↑ / ↓ + Enter", "选择并插入块"],
      ["Alt + Shift + ↑ / ↓", "上移 / 下移当前块"],
      ["Tab / Shift + Tab", "列表缩进 / 减少缩进"],
    ],
  },
];

export function ShortcutsDialog() {
  const open = useAppStore((state) => state.shortcutsOpen);
  const setOpen = useAppStore((state) => state.setShortcutsOpen);
  return (
    <Modal
      open={open}
      onClose={() => setOpen(false)}
      title="快捷键"
      subtitle="在 macOS 上，把 Ctrl 替换为 ⌘。"
      width={620}
    >
      <div className="shortcut-groups">
        {SHORTCUT_GROUPS.map((group) => (
          <section key={group.title} className="shortcut-group">
            <h3>{group.title}</h3>
            <ul>
              {group.items.map(([keys, label]) => (
                <li key={keys}>
                  <span>{label}</span>
                  <span className="shortcut-keys">
                    {keys.split(" + ").map((key) => (
                      <kbd key={key}>{key}</kbd>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Modal>
  );
}