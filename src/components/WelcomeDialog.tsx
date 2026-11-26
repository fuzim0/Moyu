import { Database, HardDrive, Link2, PenLine } from "lucide-react";
import { useAppStore } from "../state/store";
import { Modal } from "./ui/Modal";

export function WelcomeDialog() {
  const open = useAppStore((state) => state.welcomeOpen);
  const dismiss = useAppStore((state) => state.dismissWelcome);
  const pages = useAppStore((state) => state.pages);
  const openPage = useAppStore((state) => state.openPage);

  const start = async (openGuide = false) => {
    await dismiss();
    if (openGuide) {
      const guide = pages.find((page) => page.title === "快速上手");
      if (guide) await openPage(guide.id);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => void start(false)}
      width={560}
      hideClose
      className="welcome-modal"
      footer={
        <>
          <button type="button" className="button ghost" onClick={() => void start(true)}>
            查看快速上手
          </button>
          <button type="button" className="button primary" onClick={() => void start(false)} autoFocus>
            开始使用
          </button>
        </>
      }
    >
      <div className="welcome-hero">
        <div className="welcome-mark">墨</div>
        <div>
          <h2>欢迎来到墨屿</h2>
          <p>一个不需要账号、不依赖云端的个人知识工作空间。</p>
        </div>
      </div>
      <div className="welcome-features">
        <div className="welcome-feature">
          <HardDrive size={18} />
          <div>
            <strong>数据留在本地</strong>
            <span>页面、数据库和附件保存在这台设备的本地数据库中。</span>
          </div>
        </div>
        <div className="welcome-feature">
          <PenLine size={18} />
          <div>
            <strong>专注写作的编辑器</strong>
            <span>输入 / 呼出块菜单，支持标题、列表、代码、图片与附件。</span>
          </div>
        </div>
        <div className="welcome-feature">
          <Link2 size={18} />
          <div>
            <strong>让知识彼此连接</strong>
            <span>链接页面并查看反向链接，把零散笔记连成网络。</span>
          </div>
        </div>
        <div className="welcome-feature">
          <Database size={18} />
          <div>
            <strong>结构化管理</strong>
            <span>用表格、看板和日历管理任务、书单和长期项目。</span>
          </div>
        </div>
      </div>
      <p className="welcome-note">
        你的内容不会自动上传到任何服务。请定期在「设置 → 数据」中导出备份。
      </p>
    </Modal>
  );
}
