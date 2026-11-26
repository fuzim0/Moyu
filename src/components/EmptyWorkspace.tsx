import { Database, FilePlus2, PanelLeft, Plus, Settings as SettingsIcon } from "lucide-react";
import { useAppStore } from "../state/store";

export function EmptyWorkspace() {
  const pages = useAppStore((state) => state.pages);
  const createPage = useAppStore((state) => state.createPage);
  const createDatabasePage = useAppStore((state) => state.createDatabasePage);
  const openSettings = useAppStore((state) => state.openSettings);
  const toggleSidebar = useAppStore((state) => state.toggleSidebar);
  const sidebarCollapsed = useAppStore((state) => state.settings.sidebarCollapsed);

  return (
    <div className="empty-workspace">
      {sidebarCollapsed ? (
        <button type="button" className="empty-sidebar-toggle" onClick={toggleSidebar} title="展开侧边栏">
          <PanelLeft size={18} />
        </button>
      ) : null}
      <div className="empty-card">
        <div className="empty-mark">墨</div>
        <h1>{pages.length === 0 ? "从一页开始" : "选择一个页面"}</h1>
        <p>
          {pages.length === 0
            ? "写下第一个想法，或者建立一个数据库来整理任务与资料。所有内容都只会保存在这台设备上。"
            : "从左侧目录选择一个页面继续，或创建新的内容。"}
        </p>
        <div className="empty-actions">
          <button type="button" className="button primary" onClick={() => void createPage(null)}>
            <FilePlus2 size={16} /> 新建页面
          </button>
          <button type="button" className="button" onClick={() => void createDatabasePage(null)}>
            <Database size={16} /> 新建数据库
          </button>
        </div>
        <div className="empty-tips">
          <span><Plus size={13} /> Ctrl + N 新建页面</span>
          <span>Ctrl + K 搜索全部内容</span>
          {pages.length === 0 ? (
            <button type="button" className="link-button" onClick={openSettings}>
              <SettingsIcon size={13} /> 从备份恢复
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
