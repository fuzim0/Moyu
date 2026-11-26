import { ImagePlus, RotateCcw, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useAppStore } from "../state/store";
import { Modal } from "./ui/Modal";
import { ImageCropDialog } from "./ImageCropDialog";

interface WorkspaceLogoDialogProps {
  open: boolean;
  onClose: () => void;
}

export function WorkspaceLogoDialog({ open, onClose }: WorkspaceLogoDialogProps) {
  const workspace = useAppStore((state) => state.workspace);
  const updateWorkspaceLogo = useAppStore((state) => state.updateWorkspaceLogo);
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [cropOpen, setCropOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) {
      setFile(null);
      setCropOpen(false);
      setSaving(false);
    }
  }, [open]);

  const choose = (selected: File | undefined) => {
    if (!selected) return;
    if (!/^image\/(png|jpe?g|webp)$/i.test(selected.type)) {
      window.alert("请选择 PNG、JPG、JPEG 或 WEBP 图片");
      return;
    }
    setFile(selected);
    setCropOpen(true);
  };

  const reset = async () => {
    setSaving(true);
    try {
      await updateWorkspaceLogo(null);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Modal
        open={open && !cropOpen}
        onClose={onClose}
        title="知识空间头像"
        subtitle="选择本地图片后可完整预览、拖动和缩放；图片只保存在应用数据目录。"
        width={520}
        footer={
          <>
            {workspace?.logo ? (
              <button type="button" className="button ghost" onClick={() => void reset()} disabled={saving}>
                <RotateCcw size={15} /> 恢复默认图标
              </button>
            ) : null}
            <span className="footer-spacer" />
            <button type="button" className="button primary" onClick={() => inputRef.current?.click()} disabled={saving}>
              <Upload size={15} /> 选择本地图片
            </button>
          </>
        }
      >
        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          hidden
          onChange={(event) => {
            choose(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
        <div className="logo-avatar-preview">
          <div className="logo-current">
            {workspace?.logo ? <img src={workspace.logo} alt="当前头像" /> : <span>{workspace?.icon || "🏝️"}</span>}
          </div>
          <div>
            <strong>当前显示</strong>
            <p>建议使用主体清晰的图片。默认完整显示，不会未经确认强制裁掉照片边缘。</p>
          </div>
        </div>
        <button type="button" className="logo-dropzone" onClick={() => inputRef.current?.click()}>
          <ImagePlus size={26} />
          <strong>选择本地图片</strong>
          <span>支持 PNG、JPG、JPEG、WEBP</span>
          <span className="logo-default-hint">保存后进入应用数据目录，重启仍然有效</span>
        </button>
      </Modal>
      <ImageCropDialog
        open={cropOpen}
        file={file}
        title="知识空间头像"
        onClose={() => { setCropOpen(false); setFile(null); }}
        onConfirm={(dataUrl) => {
          setSaving(true);
          void updateWorkspaceLogo(dataUrl)
            .then(() => {
              setCropOpen(false);
              setFile(null);
              onClose();
            })
            .catch((error) => {
              console.error("保存工作空间头像失败", error);
              window.alert("保存失败，请重试");
            })
            .finally(() => setSaving(false));
        }}
      />
    </>
  );
}
