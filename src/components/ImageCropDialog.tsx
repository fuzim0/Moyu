import { ImagePlus, RotateCcw, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Modal } from "./ui/Modal";

const STAGE = 300;

interface ImageCropDialogProps {
  open: boolean;
  file: File | null;
  title?: string;
  onClose: () => void;
  onConfirm: (dataUrl: string) => void;
}

export function ImageCropDialog({ open, file, title = "调整图片", onClose, onConfirm }: ImageCropDialogProps) {
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dragStart = useRef({ x: 0, y: 0, ox: 0, oy: 0 });
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!open || !file) {
      setImage(null);
      setZoom(1);
      setOffset({ x: 0, y: 0 });
      setError(null);
      return;
    }
    if (!/^image\/(png|jpe?g|webp)$/i.test(file.type)) {
      setError("请选择 PNG、JPG、JPEG 或 WEBP 图片");
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      setImage(img);
      setZoom(1);
      setOffset({ x: 0, y: 0 });
      setError(null);
    };
    img.onerror = () => setError("图片读取失败，请换一张图片");
    img.src = url;
    return () => URL.revokeObjectURL(url);
  }, [open, file]);

  const geometry = useCallback((size: number) => {
    if (!image) return null;
    const base = Math.min(size / image.naturalWidth, size / image.naturalHeight);
    const scale = base * zoom;
    const width = image.naturalWidth * scale;
    const height = image.naturalHeight * scale;
    let x = (size - width) / 2 + offset.x * (size / STAGE);
    let y = (size - height) / 2 + offset.y * (size / STAGE);
    if (width <= size) x = (size - width) / 2;
    else x = Math.min(0, Math.max(size - width, x));
    if (height <= size) y = (size - height) / 2;
    else y = Math.min(0, Math.max(size - height, y));
    return { x, y, width, height };
  }, [image, zoom, offset]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!image || !stage) return;
    stage.focus();
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const factor = event.deltaY < 0 ? 1.1 : 1 / 1.1;
      setZoom((current) => Math.min(4, Math.max(1, current * factor)));
    };
    stage.addEventListener("wheel", onWheel, { passive: false });
    return () => stage.removeEventListener("wheel", onWheel);
  }, [image]);

  const reset = () => {
    setZoom(1);
    setOffset({ x: 0, y: 0 });
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !image) return;
    const context = canvas.getContext("2d");
    if (!context) return;
    context.clearRect(0, 0, STAGE, STAGE);
    const g = geometry(STAGE);
    if (g) context.drawImage(image, g.x, g.y, g.width, g.height);
  }, [image, geometry]);

  const confirm = () => {
    if (!image) return;
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 256;
    const context = canvas.getContext("2d");
    if (!context) {
      setError("无法创建图片画布");
      return;
    }
    const g = geometry(256);
    if (g) context.drawImage(image, g.x, g.y, g.width, g.height);
    onConfirm(canvas.toDataURL("image/png"));
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      subtitle="默认完整显示图片；拖动、用鼠标滚轮或右侧滑杆缩放后确认。最终保存为 256×256 PNG，不依赖原始文件路径。"
      width={620}
      footer={
        <>
          <button type="button" className="button ghost" onClick={onClose}>取消</button>
          <button type="button" className="button ghost" onClick={reset} disabled={!image}>
            <RotateCcw size={15} /> 恢复完整显示
          </button>
          <button type="button" className="button primary" onClick={confirm} disabled={!image || Boolean(error)}>
            使用这张图片
          </button>
        </>
      }
    >
      {error ? (
        <div className="image-crop-error"><X size={18} /><span>{error}</span></div>
      ) : null}
      {image ? (
        <div className="image-crop-layout">
          <div
            className="image-crop-stage"
            ref={stageRef}
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture(event.pointerId);
              setDragging(true);
              dragStart.current = { x: event.clientX, y: event.clientY, ox: offset.x, oy: offset.y };
            }}
            onPointerMove={(event) => {
              if (!dragging) return;
              setOffset({
                x: dragStart.current.ox + event.clientX - dragStart.current.x,
                y: dragStart.current.oy + event.clientY - dragStart.current.y,
              });
            }}
            onPointerUp={() => setDragging(false)}
            onPointerCancel={() => setDragging(false)}
            tabIndex={0}
            role="application"
            aria-label="图片预览，可用方向键微调、鼠标滚轮缩放、拖动调整位置"
            onKeyDown={(event) => {
              const step = event.shiftKey ? 10 : 1;
              if (event.key === "ArrowUp") {
                event.preventDefault();
                setOffset((current) => ({ ...current, y: current.y - step }));
              } else if (event.key === "ArrowDown") {
                event.preventDefault();
                setOffset((current) => ({ ...current, y: current.y + step }));
              } else if (event.key === "ArrowLeft") {
                event.preventDefault();
                setOffset((current) => ({ ...current, x: current.x - step }));
              } else if (event.key === "ArrowRight") {
                event.preventDefault();
                setOffset((current) => ({ ...current, x: current.x + step }));
              }
            }}
          >
            <canvas ref={canvasRef} width={STAGE} height={STAGE} className="image-crop-canvas" />
            <div className="image-crop-mask" />
            <div className="image-crop-guide" />
          </div>
          <div className="image-crop-controls">
            <label className="logo-control">
              <span>缩放</span>
              <input type="range" min={1} max={4} step={0.01} value={zoom} onChange={(event) => setZoom(Number(event.target.value))} />
            </label>
            <p className="logo-hint">拖动图片选择保留区域；鼠标滚轮或右侧滑杆缩放；方向键（小键盘也可）每次微调 1px，Shift + 方向键 10px。默认完整展示，放大后可自行裁剪；保存结果写入本地数据库。</p>
          </div>
        </div>
      ) : !error ? (
        <div className="image-crop-empty"><ImagePlus size={24} /><span>正在读取图片…</span></div>
      ) : null}
    </Modal>
  );
}