# 我的漫画架

给 iPad 自用的漫画阅读器。纯静态网页，无需构建，漫画只存在本机。
支持 CBZ、ZIP、CBR、RAR、PDF、EPUB（图片版）和散图；不支持 7z / CB7、带密码的压缩包、有 DRM 的书。

## 装到 iPad

1. 把本文件夹全部内容放到一个 GitHub 仓库的根目录。
2. 仓库 Settings → Pages → Source 选 Deploy from a branch，分支选 main、目录选 / (root)，保存。
3. 用 iPad 的 Safari 打开给出的网址，点“共享”→“添加到主屏幕”。
4. 从主屏幕图标打开，再导入漫画。之后断网也能用。

漫画请在主屏幕图标打开的 App 里导入：它和 Safari 里的书架是分开的。两台 iPad 需各自导入，进度不同步。

更新程序时改 `sw.js` 里的 `CACHE` 版本号，再打开两次 App 即生效。

## 第三方组件（vendor/）

fflate（MIT）、node-unrar-js（MIT，内含 RARLAB UnRAR 源码编译的解压组件，仅可用于解压）、PDF.js（Apache-2.0）。
