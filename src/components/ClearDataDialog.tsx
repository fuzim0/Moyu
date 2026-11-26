import { AlertTriangle, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Modal } from "./ui/Modal";

interface ClearDataDialogProps {
  open: boolean;
  dataDir: string;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}

export function ClearDataDialog({ open, dataDir, onClose, onConfirm }: ClearDataDialogProps) {
  const [step, setStep] = useState(1);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setStep(1);
      setTyped("");
      setBusy(false);
      setError(null);
    }
  }, [open]);

  const execute = async () => {
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "清空失败");
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={busy ? () => undefined : onClose}
      title={step === 1 ? "清空重置应用数据" : step === 2 ? "确认清空范围" : "最后一步确认"}
      width={540}
      footer={
        step === 1 ? (
          <>
            <button type="button" className="button ghost" onClick={onClose}>取消</button>
            <button type="button" className="button danger" onClick={() => setStep(2)}>继续</button>
          </>
        ) : step === 2 ? (
          <>
            <button type="button" className="button ghost" onClick={() => setStep(1)}>返回</button>
            <button type="button" className="button danger" disabled={typed.trim() !== "清空重置"} onClick={() => setStep(3)}>继续</button>
          </>
        ) : (
          <>
            <button type="button" className="button ghost" disabled={busy} onClick={() => setStep(2)}>返回</button>
            <button type="button" className="button danger" disabled={busy} onClick={() => void execute()}>
              <Trash2 size={15} /> {busy ? "正在清空…" : "确认清空并重启"}
            </button>
          </>
        )
      }
    >
      {step === 1 ? (
        <div className="clear-data-warning">
          <AlertTriangle size={24} />
          <h3>这会清除本应用的全部本地数据</h3>
          <p>页面、正文、数据库、附件、页面图标、设置和本应用创建的备份都会被删除，且无法从应用内恢复。</p>
          <ul>
            <li>不会卸载软件，也不会删除程序执行文件。</li>
            <li>建议先在「数据」页导出完整备份。</li>
            <li>操作范围仅限墨屿自己的数据目录。</li>
          </ul>
        </div>
      ) : step === 2 ? (
        <div className="clear-data-scope">
          <p>以下内容会被永久清除：</p>
          <ul>
            <li>SQLite 主数据库中的页面、正文、数据库、记录、链接和设置</li>
            <li>附件文件、页面图标图片和知识空间头像</li>
            <li>应用默认数据目录内的自动、手动、安全快照和退出备份（自定义备份文件夹不会被删除）</li>
            <li>本地草稿、标签会话状态和界面缓存</li>
          </ul>
          <p className="clear-data-path">数据目录：<code>{dataDir || "正在读取…"}</code></p>
          <label className="clear-data-typing">
            <span>请输入「清空重置」以继续：</span>
            <input
              className="input"
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              placeholder="清空重置"
              autoFocus
            />
          </label>
        </div>
      ) : (
        <div className="clear-data-final">
          <AlertTriangle size={24} />
          <h3>这是最后一次确认</h3>
          <p>点击下方按钮后，应用会清空指定的本地数据并重新启动。此操作不能撤销。</p>
          {error ? <p className="settings-warning">清空失败：{error}</p> : null}
        </div>
      )}
    </Modal>
  );
}