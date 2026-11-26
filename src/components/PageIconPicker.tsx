import { ImagePlus, SmilePlus, Upload, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ImageCropDialog } from "./ImageCropDialog";
import { PageIcon } from "./PageIcon";

const GROUPS = [
  { id: "常用", emojis: ["🏝️", "📚", "📝", "💡", "📌", "⭐", "✅", "🎯", "🔥", "🌱"] },
  { id: "写作", emojis: ["✍️", "✒️", "🪶", "📖", "📋", "🗒️", "🔖", "🧠", "🎨", "🎵"] },
  { id: "工作", emojis: ["📊", "📈", "💼", "📅", "⏳", "⚙️", "💻", "⌨️", "📎", "🔗"] },
  { id: "自然", emojis: ["🌿", "🍂", "🌻", "🌊", "🏔️", "🌙", "☀️", "☕", "🍵", "🪴"] },
];

export function PageIconPicker({
  value,
  onChange,
  onRemove,
}: {
  value: string;
  onChange: (icon: string) => void;
  onRemove: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [group, setGroup] = useState("常用");
  const [file, setFile] = useState<File | null>(null);
  const [cropOpen, setCropOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const handler = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  const chooseFile = (selected: File | undefined) => {
    if (!selected) return;
    if (!/^image\/(png|jpe?g|webp)$/i.test(selected.type)) {
      window.alert("请选择 PNG、JPG、JPEG 或 WEBP 图片");
      return;
    }
    setFile(selected);
    setCropOpen(true);
    setOpen(false);
  };

  return (
    <div className="page-icon-picker" ref={ref}>
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        hidden
        onChange={(event) => {
          chooseFile(event.target.files?.[0]);
          event.target.value = "";
        }}
      />
      {value ? (
        <button type="button" className="page-icon-current" title="更换页面图标" onClick={() => setOpen((current) => !current)}>
          <PageIcon value={value} size={34} fallback="📄" />
        </button>
      ) : (
        <button type="button" className="page-icon-add" onClick={() => setOpen((current) => !current)}>
          <SmilePlus size={15} />
          <span>添加图标</span>
        </button>
      )}

      {open ? (
        <div className="page-icon-panel" role="dialog" aria-label="选择页面图标">
          <div className="page-icon-panel-head">
            <strong>页面图标</strong>
            <button type="button" className="icon-button" title="关闭" onClick={() => setOpen(false)}>
              <X size={14} />
            </button>
          </div>
          <div className="page-icon-tabs">
            {GROUPS.map((item) => (
              <button
                type="button"
                key={item.id}
                className={group === item.id ? "active" : ""}
                onClick={() => setGroup(item.id)}
              >
                {item.id}
              </button>
            ))}
          </div>
          <div className="page-icon-grid">
            {(GROUPS.find((item) => item.id === group)?.emojis ?? []).map((emoji) => (
              <button
                type="button"
                key={emoji}
                className={emoji === value ? "active" : ""}
                onClick={() => {
                  onChange(emoji);
                  setOpen(false);
                }}
              >
                {emoji}
              </button>
            ))}
          </div>
          <div className="page-icon-panel-actions">
            <button type="button" className="button ghost small" onClick={() => inputRef.current?.click()}>
              <Upload size={14} /> 上传本地图片
            </button>
            {value ? (
              <button type="button" className="button ghost small" onClick={() => { onRemove(); setOpen(false); }}>
                移除图标
              </button>
            ) : null}
          </div>
          <p className="page-icon-hint"><ImagePlus size={12} /> 图片会在本地裁剪并随应用数据保存，不依赖原始文件路径。</p>
        </div>
      ) : null}

      <ImageCropDialog
        open={cropOpen}
        file={file}
        title="设置页面图标"
        onClose={() => { setCropOpen(false); setFile(null); }}
        onConfirm={(dataUrl) => {
          onChange(dataUrl);
          setCropOpen(false);
          setFile(null);
        }}
      />
    </div>
  );
}