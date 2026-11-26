# 桌面版说明

## 架构

- `MoyuDesktop.exe`：原生 WinForms 4.8 窗口，承载 WebView2。
- `node/node.exe` + `server.mjs`：随包附带的 Node.js 26 本地服务，启动 SQLite、HTTP API 和 SSE。
- `app/`：构建后的前端静态文件。
- 数据目录：`%APPDATA%\Moyu`。
- 安装目录：默认 `%LOCALAPPDATA%\Programs\Moyu`（当前用户安装），或便携包解压目录。

桌面壳启动本地服务后只在内部加载 `http://127.0.0.1:4177`，没有地址栏。用户不需要、也不应该手动打开浏览器访问该端口。

## 多窗口

- 原生菜单「文件 → 新建窗口」；
- 快捷键 `Ctrl+Shift+N`；
- 页面内桌面桥也可请求新窗口；
- 第二个实例启动时会通过命名管道请求已有实例开新窗口，不重复启动本地服务。

所有窗口共享 SQLite 和 SSE。正文带版本号冲突检测；数据库远端变化在安全时自动刷新，正在编辑时显示「重新加载」提示。

## 原生菜单

- 文件：新建窗口、立即备份、打开数据文件夹、退出。
- 编辑：撤销/重做/剪切/复制/粘贴。
- 视图：重新加载、缩放。
- 帮助：快捷键、数据目录、关于。

## 关闭行为

最后一个窗口关闭时：

1. 向本地服务发送 `/api/quit`；
2. 服务创建 `quit` 备份；
3. 服务退出，桌面壳退出。

因此正常关闭窗口会留下退出备份；强制结束进程则不会。

## 数据目录

```
%APPDATA%\Moyu\
  moyu.sqlite
  moyu.sqlite-wal
  moyu.sqlite-shm
  attachments\
  backups\
    imports\
    tmp\
    *.zip
    *.zip.sha256
  branding\
    logo.png
  logs\
    desktop.log
  WebView2\
```

`WebView2\` 是界面缓存，不属于知识数据；备份不包含它。