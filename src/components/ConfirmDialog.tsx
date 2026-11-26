import { useAppStore } from "../state/store";
import { Modal } from "./ui/Modal";

export function ConfirmDialog() {
  const request = useAppStore((state) => state.confirmRequest);
  const resolve = useAppStore((state) => state.resolveConfirm);
  return (
    <Modal
      open={Boolean(request)}
      onClose={() => resolve(false)}
      title={request?.title ?? ""}
      width={440}
      hideClose
      footer={
        <>
          <button type="button" className="button ghost" onClick={() => resolve(false)}>
            {request?.cancelLabel ?? "取消"}
          </button>
          <button
            type="button"
            className={`button ${request?.danger ? "danger" : "primary"}`}
            onClick={() => resolve(true)}
            autoFocus
          >
            {request?.confirmLabel ?? "确定"}
          </button>
        </>
      }
    >
      <p className="confirm-message">{request?.message}</p>
    </Modal>
  );
}
