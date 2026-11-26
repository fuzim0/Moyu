import {
  AlertTriangle,
  Check,
  Database,
  Download,
  FileArchive,
  HardDrive,
  FolderOpen,
  Info,
  Save,
  ShieldCheck,
  Clock,
  Keyboard,
  Monitor,
  Moon,
  Palette,
  RotateCcw,
  Sun,
  Trash2,
  Upload,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useAppStore } from "../state/store";
import { Modal } from "./ui/Modal";
import { SHORTCUT_GROUPS } from "./ShortcutsDialog";
import { cleanupUnusedAttachments, getStorageUsage, type StorageUsage } from "../data/attachments";
import { listTrashedPages } from "../data/pages";
import { deletePagePermanently } from "../data/pages";
import { buildBackupJson, buildBackupZip, buildMarkdownZip, importBackupFile, listBackups, createBackup, restoreBackup, deleteBackup, getBackupConfig, type BackupEntry } from "../data/backup";
import { getAppPaths, resetToEmptyWorkspace } from "../data/workspace";
import { ClearDataDialog } from "./ClearDataDialog";
import { PageIcon } from "./PageIcon";
import { importMarkdownFiles } from "../data/importMarkdown";
import { applyAppearance, loadSettings } from "../data/settings";
import { downloadBlob, dateStamp } from "../lib/files";
import { chooseDirectory, openPath } from "../lib/desktop";
import { formatDateTime, formatFileSize } from "../lib/time";
import type { AppSettings, Page } from "../types/models";

type Tab = "appearance" | "editor" | "shortcuts" | "data" | "about";

const TABS: { id: Tab; label: string; icon: React.ReactNode }[] = [
  { id: "appearance", label: "外观", icon: <Palette size={16} /> },
  { id: "editor", label: "编辑器", icon: <Keyboard size={16} /> },
  { id: "shortcuts", label: "快捷键", icon: <Keyboard size={16} /> },
  { id: "data", label: "数据", icon: <Database size={16} /> },
  { id: "about", label: "关于", icon: <Info size={16} /> },
];

export function SettingsDialog() {
  const open = useAppStore((state) => state.settingsOpen);
  const close = useAppStore((state) => state.closeSettings);
  const settings = useAppStore((state) => state.settings);
  const workspace = useAppStore((state) => state.workspace);
  const updateSettings = useAppStore((state) => state.updateSettings);
  const renameWorkspace = useAppStore((state) => state.renameWorkspace);
  const pushToast = useAppStore((state) => state.pushToast);
  const requestConfirm = useAppStore((state) => state.requestConfirm);
  const restorePage = useAppStore((state) => state.restorePage);
  const refreshPages = useAppStore((state) => state.refreshPages);
  const openPage = useAppStore((state) => state.openPage);

  const [tab, setTab] = useState<Tab>("appearance");
  const [workspaceName, setWorkspaceName] = useState(workspace?.name ?? "");
  const [usage, setUsage] = useState<StorageUsage | null>(null);
  const [usageError, setUsageError] = useState(false);
  const [trash, setTrash] = useState<Page[]>([]);
  const [backups, setBackups] = useState<BackupEntry[]>([]);
  const [backupRoot, setBackupRoot] = useState("");
  const [backupDirDraft, setBackupDirDraft] = useState(settings.backupDir || "");
  const [backupIntervalDraft, setBackupIntervalDraft] = useState(String(settings.backupIntervalMinutes));
  const [backupRetentionDraft, setBackupRetentionDraft] = useState(String(settings.backupRetention));
  const [busy, setBusy] = useState<string | null>(null);
  const [dataDir, setDataDir] = useState("");
  const [clearOpen, setClearOpen] = useState(false);
  const importRef = useRef<HTMLInputElement>(null);
  const markdownRef = useRef<HTMLInputElement>(null);

  const refreshData = async () => {
    if (!workspace) return;
    try {
      const [nextUsage, nextTrash, nextBackups, backupConfig, paths] = await Promise.all([
        getStorageUsage(),
        listTrashedPages(workspace.id),
        listBackups(),
        getBackupConfig(),
        getAppPaths(),
      ]);
      setDataDir(paths.dataDir);
      setUsage(nextUsage);
      setUsageError(false);
      setTrash(nextTrash);
      setBackups(nextBackups);
      setBackupRoot(backupConfig.dir || "");
      const latestSettings = await loadSettings();
      applyAppearance(latestSettings);
      useAppStore.setState({ settings: latestSettings });
    } catch (error) {
      console.error("读取存储信息失败", error);
      setUsageError(true);
    }
  };

  useEffect(() => {
    if (open) {
      setWorkspaceName(workspace?.name ?? "");
      setBackupDirDraft(settings.backupDir || "");
      setBackupIntervalDraft(String(settings.backupIntervalMinutes));
      setBackupRetentionDraft(String(settings.backupRetention));
      void refreshData();
    }
  }, [open, workspace?.name]);

  const set = (patch: Partial<AppSettings>) => void updateSettings(patch);

  const exportZip = async () => {
    setBusy("zip");
    try {
      const blob = await buildBackupZip();
      downloadBlob(blob, `墨屿-完整备份-${dateStamp()}.zip`);
      pushToast("success", "完整备份已导出");
    } catch (error) {
      console.error(error);
      pushToast("error", error instanceof Error ? error.message : "导出备份失败，请重试");
    } finally {
      setBusy(null);
    }
  };

  const exportJson = async () => {
    setBusy("json");
    try {
      const blob = await buildBackupJson();
      downloadBlob(blob, `墨屿-数据-${dateStamp()}.json`);
      pushToast("success", "JSON 数据已导出");
    } catch (error) {
      console.error(error);
      pushToast("error", error instanceof Error ? error.message : "导出数据失败");
    } finally {
      setBusy(null);
    }
  };

  const exportMarkdown = async () => {
    setBusy("markdown");
    try {
      const blob = await buildMarkdownZip();
      downloadBlob(blob, `墨屿-Markdown-${dateStamp()}.zip`);
      pushToast("success", "Markdown 已打包导出");
    } catch (error) {
      console.error(error);
      pushToast("error", error instanceof Error ? error.message : "导出 Markdown 失败");
    } finally {
      setBusy(null);
    }
  };

  const handleImport = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const isJson = file.name.toLowerCase().endsWith(".json");
    const confirmed = await requestConfirm({
      title: "导入备份并替换当前数据？",
      message: `将使用「${file.name}」替换当前工作空间的所有页面、数据库和附件。\n${isJson ? "JSON 备份不包含附件文件。\n" : ""}此操作无法撤销，建议先导出当前数据的备份。`,
      confirmLabel: "导入并替换",
      danger: true,
    });
    if (!confirmed) return;
    setBusy("import");
    try {
      const result = await importBackupFile(file);
      pushToast("success", `导入完成：${result.pages} 个页面、${result.records} 条记录`);
      window.setTimeout(() => window.location.reload(), 700);
    } catch (error) {
      console.error(error);
      pushToast("error", error instanceof Error ? error.message : "导入失败，文件可能已损坏");
      setBusy(null);
    }
  };

  const handleCleanupAttachments = async () => {
    setBusy("cleanup");
    try {
      const result = await cleanupUnusedAttachments();
      await refreshData();
      if (result.count === 0) {
        pushToast("info", "没有发现未引用的附件");
      } else {
        pushToast("success", `已清理 ${result.count} 个未引用附件，释放 ${formatFileSize(result.bytes)}`);
      }
    } catch (error) {
      console.error(error);
      pushToast("error", "清理附件失败");
    } finally {
      setBusy(null);
    }
  };

  const backupKindLabel = (kind: string) => {
    if (kind === "auto") return "自动";
    if (kind === "safety") return "安全快照";
    if (kind === "quit") return "退出";
    if (kind === "import") return "导入前";
    return "手动";
  };

  const commitBackupNumbers = () => {
    const interval = Number(backupIntervalDraft);
    const retention = Number(backupRetentionDraft);
    if (!Number.isInteger(interval) || interval < 5 || interval > 10080) {
      setBackupIntervalDraft(String(settings.backupIntervalMinutes));
      pushToast("warning", "自动备份间隔必须是 5–10080 之间的整数分钟");
      return;
    }
    if (!Number.isInteger(retention) || retention < 1 || retention > 100) {
      setBackupRetentionDraft(String(settings.backupRetention));
      pushToast("warning", "自动备份数量必须是 1–100 之间的整数");
      return;
    }
    setBackupIntervalDraft(String(interval));
    setBackupRetentionDraft(String(retention));
    if (interval !== settings.backupIntervalMinutes || retention !== settings.backupRetention) {
      void updateSettings({ backupIntervalMinutes: interval, backupRetention: retention });
    }
  };

  const handleBackupNow = async () => {
    setBusy("backup");
    try {
      const entry = await createBackup("manual");
      await refreshData();
      pushToast("success", "备份已保存：" + entry.fileName);
    } catch (error) {
      console.error(error);
      pushToast("error", error instanceof Error ? error.message : "备份失败");
    } finally {
      setBusy(null);
    }
  };

  const handleChooseBackupDir = async () => {
    const dir = await chooseDirectory(settings.backupDir || backupRoot);
    if (!dir) return;
    setBackupDirDraft(dir);
    await updateSettings({ backupDir: dir });
    await refreshData();
    pushToast("success", "自动备份位置已更新");
  };

  const handleApplyBackupDir = async () => {
    await updateSettings({ backupDir: backupDirDraft.trim() });
    await refreshData();
    pushToast("success", "备份位置已保存");
  };

  const handleOpenBackupDir = async () => {
    const dir = settings.backupDir || backupRoot;
    if (!dir) {
      pushToast("info", "请先选择一个备份文件夹");
      return;
    }
    await openPath(dir);
  };

  const handleRestoreBackup = async (entry: BackupEntry) => {
    const confirmed = await requestConfirm({
      title: "从备份恢复？",
      message:
        "将使用「" +
        entry.fileName +
        "」恢复工作空间。恢复前墨屿会自动把当前数据另存为安全备份；恢复完成后应用会重新加载。",
      confirmLabel: "恢复此备份",
      danger: true,
    });
    if (!confirmed) return;
    setBusy("restore");
    try {
      const result = await restoreBackup(entry.id);
      pushToast("success", "恢复完成：" + result.result.pages + " 个页面；当前数据已另存为安全备份");
      window.setTimeout(() => window.location.reload(), 900);
    } catch (error) {
      console.error(error);
      pushToast("error", error instanceof Error ? error.message : "恢复备份失败");
      setBusy(null);
    }
  };

  const handleDeleteBackup = async (entry: BackupEntry) => {
    const confirmed = await requestConfirm({
      title: "删除这个备份文件？",
      message: "将删除磁盘上的备份文件「" + entry.fileName + "」。此操作无法撤销。",
      confirmLabel: "删除备份",
      danger: true,
    });
    if (!confirmed) return;
    try {
      await deleteBackup(entry.id);
      await refreshData();
      pushToast("success", "备份已删除");
    } catch (error) {
      console.error(error);
      pushToast("error", "删除备份失败");
    }
  };

  const handleMarkdownImport = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (files.length === 0 || !workspace) return;
    setBusy("md-import");
    try {
      const created = await importMarkdownFiles(files, workspace.id);
      await refreshPages();
      pushToast("success", `已导入 ${created.length} 个 Markdown 页面`);
      if (created[0]) {
        close();
        await openPage(created[0].id);
      }
    } catch (error) {
      console.error(error);
      pushToast("error", "Markdown 导入失败，请检查文件格式");
    } finally {
      setBusy(null);
    }
  };

  const clearAllData = async () => {
    setBusy("reset");
    try {
      await resetToEmptyWorkspace(true);
      try {
        for (const key of Object.keys(localStorage)) if (key.startsWith("moyu:")) localStorage.removeItem(key);
        for (const key of Object.keys(sessionStorage)) if (key.startsWith("moyu:")) sessionStorage.removeItem(key);
      } catch { /* ignore */ }
      window.location.reload();
    } catch (error) {
      console.error(error);
      setBusy(null);
      throw error;
    }
  };

  const handleDeleteTrash = async (page: Page) => {
    const confirmed = await requestConfirm({
      title: "永久删除页面？",
      message: `「${page.title || "无标题"}」及其子页面、正文和附件会被永久删除，此操作无法撤销。`,
      confirmLabel: "永久删除",
      danger: true,
    });
    if (!confirmed) return;
    try {
      await deletePagePermanently(page.id);
      await refreshData();
      pushToast("success", "页面已永久删除");
    } catch (error) {
      console.error(error);
      pushToast("error", "永久删除失败");
    }
  };

  const saveWorkspaceName = () => {
    const trimmed = workspaceName.trim();
    if (trimmed && trimmed !== workspace?.name) void renameWorkspace(trimmed);
    else setWorkspaceName(workspace?.name ?? "");
  };

  return (
    <>
    <Modal open={open} onClose={close} title="设置" subtitle="所有设置只保存在本机。" width={860} className="settings-modal">
      <div className="settings-layout">
        <nav className="settings-nav">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`settings-tab${tab === item.id ? " active" : ""}`}
              onClick={() => setTab(item.id)}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </nav>
        <div className="settings-content">
          {tab === "appearance" ? (
            <>
              <section className="settings-section">
                <h3>工作空间</h3>
                <p className="settings-hint">名称会显示在侧边栏顶部。</p>
                <div className="settings-inline">
                  <input
                    className="input"
                    value={workspaceName}
                    onChange={(event) => setWorkspaceName(event.target.value)}
                    onBlur={saveWorkspaceName}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.currentTarget.blur();
                      }
                    }}
                  />
                  <span className="settings-badge">本地</span>
                </div>
              </section>
              <section className="settings-section">
                <h3>主题</h3>
                <p className="settings-hint">选择适合当前环境与阅读习惯的外观。</p>
                <div className="theme-options">
                  {[
                    { value: "light" as const, label: "浅色", icon: <Sun size={18} /> },
                    { value: "dark" as const, label: "深色", icon: <Moon size={18} /> },
                    { value: "system" as const, label: "跟随系统", icon: <Monitor size={18} /> },
                  ].map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      className={`theme-card${settings.theme === option.value ? " active" : ""}`}
                      onClick={() => set({ theme: option.value })}
                    >
                      <div className={`theme-preview theme-${option.value}`}>
                        <span className="theme-preview-sidebar" />
                        <span className="theme-preview-content">
                          <span />
                          <span />
                          <span />
                        </span>
                      </div>
                      <span className="theme-label">
                        {option.icon}
                        {option.label}
                        {settings.theme === option.value ? <Check size={14} /> : null}
                      </span>
                    </button>
                  ))}
                </div>
              </section>
              <section className="settings-section">
                <h3>排版</h3>
                <div className="settings-row">
                  <div>
                    <div className="settings-label">正文字体</div>
                    <div className="settings-hint">影响编辑器中的阅读与写作体验。</div>
                  </div>
                  <div className="segment-control">
                    <button
                      type="button"
                      className={settings.fontFamily === "sans" ? "active" : ""}
                      onClick={() => set({ fontFamily: "sans" })}
                    >
                      无衬线
                    </button>
                    <button
                      type="button"
                      className={settings.fontFamily === "serif" ? "active" : ""}
                      onClick={() => set({ fontFamily: "serif" })}
                    >
                      衬线
                    </button>
                  </div>
                </div>
                <div className="settings-row">
                  <div>
                    <div className="settings-label">字号</div>
                    <div className="settings-hint">{settings.fontSize}px</div>
                  </div>
                  <input
                    type="range"
                    min={14}
                    max={21}
                    step={1}
                    value={settings.fontSize}
                    onChange={(event) => set({ fontSize: Number(event.target.value) })}
                  />
                </div>
                <div className="settings-row">
                  <div>
                    <div className="settings-label">内容宽度</div>
                    <div className="settings-hint">{settings.contentWidth}px</div>
                  </div>
                  <input
                    type="range"
                    min={620}
                    max={1040}
                    step={20}
                    value={settings.contentWidth}
                    onChange={(event) => set({ contentWidth: Number(event.target.value) })}
                  />
                </div>
                <div className="type-preview">
                  <p className={`preview-title font-${settings.fontFamily}`}>安静地记录，慢慢地积累。</p>
                  <p className={`preview-body font-${settings.fontFamily}`}>
                    好的工作空间不会催促你。它只是把重要的内容放在手边，让想法可以随时回来。
                  </p>
                </div>
              </section>
            </>
          ) : null}

          {tab === "editor" ? (
            <>
              <section className="settings-section">
                <h3>写作体验</h3>
                <label className="settings-toggle-row">
                  <div>
                    <div className="settings-label">显示字数统计</div>
                    <div className="settings-hint">在编辑器底部显示字数与字符数。</div>
                  </div>
                  <input
                    type="checkbox"
                    className="switch"
                    checked={settings.showWordCount}
                    onChange={(event) => set({ showWordCount: event.target.checked })}
                  />
                </label>
                <label className="settings-toggle-row">
                  <div>
                    <div className="settings-label">拼写检查</div>
                    <div className="settings-hint">使用浏览器内置的拼写检查能力。</div>
                  </div>
                  <input
                    type="checkbox"
                    className="switch"
                    checked={settings.spellcheck}
                    onChange={(event) => set({ spellcheck: event.target.checked })}
                  />
                </label>
              </section>
              <section className="settings-section">
                <h3>编辑器快捷方式</h3>
                <p className="settings-hint">
                  输入 / 可以插入标题、列表、代码块、图片与页面链接。选中文字后会浮出格式工具栏。
                </p>
                <button type="button" className="button" onClick={() => setTab("shortcuts")}>
                  <Keyboard size={15} /> 查看全部快捷键
                </button>
              </section>
              <section className="settings-section">
                <h3>自动保存</h3>
                <p className="settings-hint">
                  停止输入约 0.7 秒后自动写入本地数据库；切换页面或隐藏窗口时会立即保存。若写入失败，编辑器顶部会提示并提供重试，同时保留一份本地草稿。
                </p>
              </section>
            </>
          ) : null}

          {tab === "shortcuts" ? (
            <section className="settings-section">
              <h3>快捷键</h3>
              <p className="settings-hint">以下快捷键在当前桌面应用中实际生效。macOS 上把 Ctrl 替换为 ⌘。</p>
              <div className="shortcut-groups settings-shortcuts">
                {SHORTCUT_GROUPS.map((group) => (
                  <section key={group.title} className="shortcut-group">
                    <h3>{group.title}</h3>
                    <ul>
                      {group.items.map(([keys, label]) => (
                        <li key={keys}>
                          <span>{label}</span>
                          <span className="shortcut-keys">{keys.replace(/\s*\/\s*⌘/g, "")}</span>
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            </section>
          ) : null}

          {tab === "data" ? (
            <>
              <section className="settings-section">
                <h3>存储概览</h3>
                <div className="storage-grid">
                  <div className="storage-card">
                    <HardDrive size={18} />
                    <div>
                      <strong>{usage ? `${usage.pages} 个页面` : "…"}</strong>
                      <span>{usage ? `${usage.records} 条数据库记录` : "读取中"}</span>
                    </div>
                  </div>
                  <div className="storage-card">
                    <FileArchive size={18} />
                    <div>
                      <strong>{usage ? `${usage.attachments} 个附件` : "…"}</strong>
                      <span>{usage ? formatFileSize(usage.attachmentBytes) : "读取中"}</span>
                    </div>
                  </div>
                  <div className="storage-card">
                    <Database size={18} />
                    <div>
                      <strong>
                        {usage?.estimatedUsage !== undefined ? formatFileSize(usage.estimatedUsage) : "本地数据库"}
                      </strong>
                      <span>SQLite · 本地应用数据目录</span>
                    </div>
                  </div>
                </div>
                <p className="settings-hint">
                  墨屿使用本地 SQLite 数据库和文件目录保存页面、数据库与附件，不使用云端。数据目录与程序安装目录分离，卸载或更新程序不会删除它。
                </p>
                <div className="data-inline-actions">
                  <button
                    type="button"
                    className="button small"
                    onClick={() => void openPath(dataDir)}
                    disabled={!dataDir}
                  >
                    <FolderOpen size={14} /> 打开本地应用数据库目录
                  </button>
                  <button
                    type="button"
                    className="button ghost small"
                    onClick={() => void handleCleanupAttachments()}
                    disabled={busy !== null}
                  >
                    <Trash2 size={14} /> {busy === "cleanup" ? "正在清理…" : "清理未引用附件"}
                  </button>
                </div>
                <p className="settings-hint data-path-hint">数据库目录：{dataDir || "读取中…"}</p>
              </section>
              <section className="settings-section">
                <h3>自动磁盘备份</h3>
                <p className="settings-hint">
                  备份会写入你选择的本地文件夹，包含 SQLite 快照、页面、数据库、设置和附件，并附带 SHA-256 校验。备份在后台生成，不影响编辑。
                </p>
                <div className="backup-config">
                  <div className="backup-dir-row">
                    <div className="backup-dir-input">
                      <span className="settings-label">备份位置</span>
                      <input
                        className="input small"
                        value={backupDirDraft}
                        placeholder={backupRoot || "默认位置：应用数据目录/backups"}
                        onChange={(event) => setBackupDirDraft(event.target.value)}
                        onBlur={() => void handleApplyBackupDir()}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            event.preventDefault();
                            void handleApplyBackupDir();
                          }
                        }}
                      />
                    </div>
                    <button type="button" className="button small" onClick={() => void handleChooseBackupDir()}>
                      <FolderOpen size={14} /> 选择文件夹
                    </button>
                    <button
                      type="button"
                      className="button ghost small"
                      onClick={() => void handleOpenBackupDir()}
                      disabled={!settings.backupDir && !backupRoot}
                    >
                      打开
                    </button>
                  </div>
                  <label className="settings-toggle-row backup-enable-row">
                    <div>
                      <div className="settings-label">开启自动磁盘备份</div>
                      <div className="settings-hint">关闭后不会再按计划生成新的自动备份；手动备份仍然可用。</div>
                    </div>
                    <input
                      type="checkbox"
                      className="switch"
                      checked={settings.autoBackupEnabled}
                      onChange={(event) => {
                        const enabled = event.target.checked;
                        if (enabled && !(Number(backupIntervalDraft) >= 5)) setBackupIntervalDraft("30");
                        void updateSettings({ autoBackupEnabled: enabled, ...(enabled && !(Number(backupIntervalDraft) >= 5) ? { backupIntervalMinutes: 30 } : {}) });
                      }}
                    />
                  </label>
                  <div className="backup-config-grid">
                    <label className="backup-config-item">
                      <span>自动备份间隔（分钟）</span>
                      <input
                        className="input small"
                        type="number"
                        inputMode="numeric"
                        min={5}
                        max={10080}
                        step={1}
                        value={backupIntervalDraft}
                        disabled={!settings.autoBackupEnabled}
                        onChange={(event) => setBackupIntervalDraft(event.target.value)}
                        onBlur={commitBackupNumbers}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); }
                        }}
                      />
                      <small className="settings-hint">可填写 5–10080 的整数分钟。</small>
                    </label>
                    <label className="backup-config-item">
                      <span>保存自动备份数量</span>
                      <input
                        className="input small"
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={100}
                        step={1}
                        value={backupRetentionDraft}
                        onChange={(event) => setBackupRetentionDraft(event.target.value)}
                        onBlur={commitBackupNumbers}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); }
                        }}
                      />
                      <small className="settings-hint">仅保留最近生成的指定数量的自动备份。当新备份超过此数量时，会自动删除最早的自动备份。</small>
                    </label>
                  </div>
                  <div className="backup-actions">
                    <button type="button" className="button small" onClick={() => void handleBackupNow()} disabled={busy !== null}>
                      <Save size={14} /> {busy === "backup" ? "正在备份…" : "立即备份到磁盘"}
                    </button>
                    <span className="settings-hint">
                      上次备份：{settings.lastBackupAt ? formatDateTime(settings.lastBackupAt) : "尚未备份"}
                    </span>
                  </div>
                </div>
              </section>
              <section className="settings-section danger-section">
                <h3>清空重置</h3>
                <p className="settings-hint">
                  清空本应用自己的页面、数据库、附件、设置、图标和备份，并恢复为空白工作空间。不会卸载软件或删除程序文件。
                </p>
                <button type="button" className="button danger-ghost" onClick={() => setClearOpen(true)}>
                  <Trash2 size={15} /> 清空重置…
                </button>
              </section>
              <section className="settings-section">
                <h3>备份历史</h3>
                {backups.length === 0 ? (
                  <p className="settings-hint">还没有磁盘备份。点击「立即备份到磁盘」创建第一份。</p>
                ) : (
                  <ul className="backup-list">
                    {backups.map((entry) => (
                      <li key={entry.id} className={`backup-row status-${entry.status}`}>
                        <ShieldCheck size={16} className="backup-row-icon" />
                        <div className="backup-row-main">
                          <span className="backup-row-title">
                            {backupKindLabel(entry.kind)} · {new Date(entry.createdAt).toLocaleString("zh-CN")}
                            {entry.status !== "valid" ? <em className="backup-status">{entry.status === "missing" ? "文件缺失" : entry.status}</em> : null}
                          </span>
                          <span className="backup-row-meta">
                            {entry.size ? formatFileSize(entry.size) : "—"}
                            {entry.counts ? ` · ${entry.counts.pages} 页 / ${entry.counts.records} 条记录` : ""}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="button ghost small"
                          onClick={() => void handleRestoreBackup(entry)}
                          disabled={busy !== null || !entry.exists}
                        >
                          <Clock size={14} /> 恢复
                        </button>
                        <button
                          type="button"
                          className="button danger-ghost small"
                          onClick={() => void handleDeleteBackup(entry)}
                          disabled={busy !== null}
                        >
                          <Trash2 size={14} /> 删除
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              <section className="settings-section">
                <h3>导出与导入</h3>
                <div className="data-actions">
                  <button type="button" className="data-action" onClick={() => void exportZip()} disabled={busy !== null}>
                    <Download size={18} />
                    <span>
                      <strong>{busy === "zip" ? "正在打包…" : "导出完整备份"}</strong>
                      <small>zip · 页面、数据库、设置与附件</small>
                    </span>
                  </button>
                  <button type="button" className="data-action" onClick={() => void exportJson()} disabled={busy !== null}>
                    <Download size={18} />
                    <span>
                      <strong>{busy === "json" ? "正在导出…" : "导出 JSON 数据"}</strong>
                      <small>可读文本 · 不包含附件二进制</small>
                    </span>
                  </button>
                  <button type="button" className="data-action" onClick={() => void exportMarkdown()} disabled={busy !== null}>
                    <FileArchive size={18} />
                    <span>
                      <strong>{busy === "markdown" ? "正在导出…" : "导出 Markdown 包"}</strong>
                      <small>按页面层级组织 · 附件保持可用</small>
                    </span>
                  </button>
                  <button
                    type="button"
                    className="data-action"
                    onClick={() => importRef.current?.click()}
                    disabled={busy !== null}
                  >
                    <Upload size={18} />
                    <span>
                      <strong>{busy === "import" ? "正在导入…" : "导入备份"}</strong>
                      <small>zip 或 JSON · 会替换当前数据</small>
                    </span>
                  </button>
                  <button
                    type="button"
                    className="data-action"
                    onClick={() => markdownRef.current?.click()}
                    disabled={busy !== null}
                  >
                    <Upload size={18} />
                    <span>
                      <strong>{busy === "md-import" ? "正在导入…" : "导入 Markdown"}</strong>
                      <small>.md 文件 · 生成新页面，不覆盖现有内容</small>
                    </span>
                  </button>
                  <input
                    ref={importRef}
                    type="file"
                    accept=".zip,.json,application/zip,application/json"
                    hidden
                    onChange={(event) => void handleImport(event)}
                  />
                  <input
                    ref={markdownRef}
                    type="file"
                    accept=".md,.markdown,text/markdown"
                    multiple
                    hidden
                    onChange={(event) => void handleMarkdownImport(event)}
                  />
                </div>
              </section>
              <section className="settings-section">
                <h3>回收站</h3>
                {trash.length === 0 ? (
                  <p className="settings-hint">回收站是空的。</p>
                ) : (
                  <ul className="trash-list">
                    {trash.map((page) => (
                      <li key={page.id} className="trash-row">
                        <span className="trash-icon"><PageIcon value={page.icon} size={16} fallback={page.kind === "database" ? "🗂️" : "📄"} /></span>
                        <div className="trash-main">
                          <span className="trash-title">{page.title || "无标题"}</span>
                          <span className="trash-meta">
                            {page.trashedAt ? `回收于 ${formatDateTime(page.trashedAt)}` : ""}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="button ghost small"
                          onClick={async () => {
                            await restorePage(page.id);
                            await refreshData();
                          }}
                        >
                          <RotateCcw size={14} /> 恢复
                        </button>
                        <button
                          type="button"
                          className="button danger-ghost small"
                          onClick={() => void handleDeleteTrash(page)}
                        >
                          <Trash2 size={14} /> 永久删除
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          ) : null}

          {tab === "about" ? (
            <section className="settings-section about-section">
              <div className="about-mark">墨</div>
              <h3>墨屿</h3>
              <p className="about-version">版本 1.0.0 · 本地优先</p>
              <p className="about-text">
                墨屿是一个受 AppFlowy、Notion 与 Obsidian 启发的个人知识工作空间。它把页面、块编辑器、数据库与双向链接放在一个安静的界面里，所有内容默认保存在你的设备上。
              </p>
              <div className="about-grid">
                <div>
                  <strong>无账号</strong>
                  <span>打开即用，没有注册和登录。</span>
                </div>
                <div>
                  <strong>离线可用</strong>
                  <span>核心功能不依赖网络请求。</span>
                </div>
                <div>
                  <strong>数据自主</strong>
                  <span>随时导出完整备份与 Markdown。</span>
                </div>
                <div>
                  <strong>技术栈</strong>
                  <span>React · TypeScript · TipTap · Dexie</span>
                </div>
              </div>
              <p className="settings-hint">
                当前版本不包含 AI 功能，也不会向任何第三方服务发送你的内容。
              </p>
            </section>
          ) : null}
        </div>
      </div>
    </Modal>
    <ClearDataDialog
      open={clearOpen}
      dataDir={dataDir}
      onClose={() => setClearOpen(false)}
      onConfirm={clearAllData}
    />
    </>
  );
}