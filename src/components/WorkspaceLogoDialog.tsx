import { ImagePlus, RotateCcw, Upload, UserRound } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAppStore } from "../state/store";
import { Modal } from "./ui/Modal";

interface WorkspaceLogoDialogProps {
  open: boolean;
  onClose: () => void;
}

const VIEW = 300;

export function WorkspaceLogoDialog({ open, onClose }: WorkspaceLogoDialogProps) {
  const workspace = useAppStore((state) => state.workspace);
  const updateWorkspaceLogo = useAppStore((state) => state.updateWorkspaceLogo);
  const inputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragStart = useRef({ x: 0, y: 0, ox: 0, oy: 0 });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) {
      setImage(null);
      setZoom(1);
      setOffset({ x: 0, y: 0 });
      setSaving(false);
    }
  }, [open]);

  const geometry = useCallback(
    (size: number) => {
      if (!image) return null;
      const base = Math.max(size / image.naturalWidth, size / image.naturalHeight);
      const scale = base * zoom;
      const width = image.naturalWidth * scale;
      const height = image.naturalHeight * scale;
      let x = (size - width) / 2 + offset.x * (size / VIEW);
      let y = (size - height) / 2 + offset.y * (size / VIEW);
      x = Math.min(0, Math.max(size - width, x));
      y = Math.min(0, Math.max(size - height, y));
      return { x, y, width, height };
    },
    [image, zoom, offset],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !image) return;
    const context = canvas.getContext("2d");
    if (!context) return;
    context.clearRect(0, 0, VIEW, VIEW);
    const g = geometry(VIEW);
    if (g) context.drawImage(image, g.x, g.y, g.width, g.height);
  }, [image, geometry, open]);

  const pickFile = () => inputRef.current?.click();

  const onFile = (file: File | undefined) => {
    if (!file) return;
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) {
      alert("请选择 PNG、JPG 或 WEBP 图片");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        setImage(img);
        setZoom(1);
        setOffset({ x: 0, y: 0 });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const save = async () => {
    if (!image) return;
    setSaving(true);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = 256;
      canvas.height = 256;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("无法创建图片画布");
      const g = geometry(256);
      if (!g) throw new Error("图片尚未准备好");
      context.drawImage(image, g.x, g.y, g.width, g.height);
      const dataUrl = canvas.toDataURL("image/png");
      await updateWorkspaceLogo(dataUrl);
      onClose();
    } catch (error) {
      console.error("保存工作空间头像失败", error);
      alert("保存失败，请重试");
    } finally {
      setSaving(false);
    }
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
    <Modal
      open={open}
      onClose={onClose}
      title="知识空间头像"
      subtitle="选择一张图片作为左上角的标识，图片只保存在本地。"
      width={560}
      footer={
        <>
          {workspace?.logo ? (
            <button type="button" className="button ghost" onClick={() => void reset()} disabled={saving}>
              <RotateCcw size={15} /> 恢复默认图标
            </button>
          ) : null}
          <span className="footer-spacer" />
          <button type="button" className="button ghost" onClick={pickFile} disabled={saving}>
            <Upload size={15} /> 更换图片
          </button>
          <button type="button" className="button primary" onClick={() => void save()} disabled={!image || saving}>
            {saving ? "保存中…" : "保存头像"}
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
          onFile(event.target.files?.[0]);
          event.target.value = "";
        }}
      />
      <div className="logo-avatar-preview">
        <div className="logo-current">
          {workspace?.logo ? <img src={workspace.logo} alt="当前头像" /> : <span>{workspace?.icon || "🏝️"}</span>}
        </div>
        <div>
          <strong>当前显示</strong>
          <p>建议使用主体清晰、接近正方形的图片。保存后可随时更换或恢复默认。</p>
        </div>
      </div>
      {image ? (
        <div className="logo-crop">
          <div className="logo-crop-stage">
            <canvas
              ref={canvasRef}
              width={VIEW}
              height={VIEW}
              className="logo-crop-canvas"
              onPointerDown={(event) => {
                event.currentTarget.setPointerCapture(event.pointerId);
                setDragging(true);
                dragStart.current = { x: event.clientX, y: event.clientY, ox: offset.x, oy: offset.y };
              }}
              onPointerMove={(event) => {
                if (!dragging) return;
                const dx = event.clientX - dragStart.current.x;
                const dy = event.clientY - dragStart.current.y;
                setOffset({ x: dragStart.current.ox + dx, y: dragStart.current.oy + dy });
              }}
              onPointerUp={() => setDragging(false)}
              onPointerCancel={() => setDragging(false)}
            />
            <div className="logo-crop-guide" />
          </div>
          <div className="logo-crop-controls">
            <label className="logo-control">
              <span>缩放</span>
              <input type="range" min={1} max={3} step={0.01} value={zoom} onChange={(event) => setZoom(Number(event.target.value))} />
            </label>
            <label className="logo-control">
              <span>水平</span>
              <input type="range" min={-VIEW / 2} max={VIEW / 2} step={1} value={offset.x} onChange={(event) => setOffset((current) => ({ ...current, x: Number(event.target.value) }))} />
            </label>
            <label className="logo-control">
              <span>垂直</span>
              <input type="range" min={-VIEW / 2} max={VIEW / 2} step={1} value={offset.y} onChange={(event) => setOffset((current) => ({ ...current, y: Number(event.target.value) }))} />
            </label>
            <p className="logo-hint">拖动图片调整位置，滑动缩放，让主体保持在方框中央。</p>
          </div>
        </div>
      ) : (
        <button type="button" className="logo-dropzone" onClick={pickFile}>
          <ImagePlus size={26} />
          <strong>选择本地图片</strong>
          <span>支持 PNG、JPG、JPEG、WEBP，保存后作为知识空间头像</span>
          <span className="logo-default-hint"><UserRound size={13} /> 默认使用当前知识空间图标</span>
        </button>
      )}
    </Modal>
  );
}
