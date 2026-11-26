# 桌面版说明

## 架构

- `MoyuDesktop.exe`：原生 WinForms 4.8 窗口，承载 WebView2。
- `node/node.exe` + `server.mjs`：随包附带的 Node.js 26 本地服务，启动 SQLite、HTTP API 和 SSE。
- `app/`：构建后的前端静态文件。
- 数据目录：`%APPDATA%\Moyu`。
- 安装目录：默认 `%LOCALAPPDATA%\Programs\Moyu`（当前用户安装），安装界面可修改，或便携包解压目录。

桌面壳启动本地服务后只在内部加载 `http://127.0.0.1:4177`，没有地址栏。用户不需要、也不应该手动打开浏览器访问该端口。

## 单实例与窗口

- 命名 Mutex 保证同一用户只有一个主实例；
- 第二次启动通过命名管道发送“激活”请求，已有主窗口会恢复、前置并获得焦点；
- 安装器自动启动同样走单实例路径，不会产生第二个主窗口；
- 不提供“新建窗口”菜单或快捷键。

窗口大小、位置和最大化状态保存在 `%APPDATA%\Moyu\window-state.json`。保存采用防抖，关闭时再保存最终状态；恢复时按当前显示器工作区校正，最小尺寸 860×560。默认窗口使用主屏工作区的约 88%，上限 1500×980。

## 原生菜单

- 文件：立即备份、打开数据文件夹、退出。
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
  window-state.json
  logs\
    desktop.log
  WebView2\
```

`WebView2\` 是界面缓存，不属于知识数据；备份不包含它。