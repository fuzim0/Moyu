import { NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import { ImageOff } from "lucide-react";
import { useEffect, useState } from "react";
import { getAttachmentUrl } from "../../data/attachments";

export function AttachmentImageView({ node, selected }: NodeViewProps) {
  const rawSrc = String(node.attrs.src ?? "");
  const alt = String(node.attrs.alt ?? "图片");
  const [src, setSrc] = useState<string | null>(rawSrc.startsWith("attachment:") ? null : rawSrc);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (!rawSrc.startsWith("attachment:")) {
      setSrc(rawSrc);
      setMissing(false);
      return;
    }
    const id = rawSrc.slice("attachment:".length);
    void (async () => {
      const url = await getAttachmentUrl(id);
      if (cancelled) return;
      if (!url) setMissing(true);
      else setSrc(url);
    })();
    return () => {
      cancelled = true;
    };
  }, [rawSrc]);

  return (
    <NodeViewWrapper className={`image-node${selected ? " is-selected" : ""}`} as="figure">
      {missing ? (
        <div className="image-missing">
          <ImageOff size={22} />
          <span>图片文件缺失</span>
        </div>
      ) : src ? (
        <img src={src} alt={alt} draggable={false} loading="lazy" />
      ) : (
        <div className="image-loading">正在读取本地图片…</div>
      )}
      {alt && alt !== "图片" ? <figcaption>{alt}</figcaption> : null}
    </NodeViewWrapper>
  );
}
