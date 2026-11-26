import { NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import { Download, FileText, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { getAttachment, getAttachmentUrl } from "../../data/attachments";
import { formatFileSize } from "../../lib/time";

export function AttachmentView({ node, deleteNode, selected }: NodeViewProps) {
  const attachmentId = String(node.attrs.attachmentId ?? "");
  const name = String(node.attrs.name ?? "附件");
  const size = Number(node.attrs.size ?? 0);
  const [url, setUrl] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (!attachmentId) {
      setMissing(true);
      return;
    }
    void (async () => {
      const attachment = await getAttachment(attachmentId);
      if (!attachment) {
        if (!cancelled) setMissing(true);
        return;
      }
      const objectUrl = await getAttachmentUrl(attachmentId);
      if (!cancelled) setUrl(objectUrl);
    })();
    return () => {
      cancelled = true;
    };
  }, [attachmentId]);

  return (
    <NodeViewWrapper className={`attachment-card${selected ? " is-selected" : ""}`} data-drag-handle>
      <div className="attachment-icon">
        <FileText size={18} />
      </div>
      <div className="attachment-meta">
        <div className="attachment-name" title={name}>{name}</div>
        <div className="attachment-sub">
          {missing ? "文件缺失" : `${formatFileSize(size)} · 保存在本地`}
        </div>
      </div>
      <div className="attachment-actions" contentEditable={false}>
        {url ? (
          <a href={url} download={name} className="icon-button" title="下载附件" onClick={(event) => event.stopPropagation()}>
            <Download size={16} />
          </a>
        ) : null}
        <button
          type="button"
          className="icon-button"
          title="移除附件"
          onClick={() => deleteNode()}
        >
          <Trash2 size={16} />
        </button>
      </div>
    </NodeViewWrapper>
  );
}
