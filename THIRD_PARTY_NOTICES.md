# AISeller 桌面端第三方组件

本清单对应桌面端的 [npm 锁文件](package-lock.json)。独立桌面端仓库提供源码和依赖声明，不包含已安装的 npm 包、Electron 运行时或安装包。以下许可标识适用于对应组件。新源码版的 AISeller 自有内容按随附的《AISeller Desktop 非商业使用许可协议 1.0》提供，商用须事先取得书面授权。下表中的第三方许可仅适用于相应组件。

| 直接运行依赖 | 锁定版本 | 包声明的许可 |
| --- | --- | --- |
| @modelcontextprotocol/sdk | 1.32.3 | MIT |
| ipaddr.js | 2.5.0 | MIT |
| lucide-react | 1.94.0 | ISC，部分源自 Feather 的图标另有 MIT 声明 |
| parse5 | 7.3.0 | MIT |
| react / react-dom | 19.3.1 | MIT |
| react-markdown | 10.1.0 | MIT |
| zod | 4.6.7 | MIT |

构建与测试依赖包含 Electron、Vite 和 Prettier（MIT）、Playwright Core（Apache-2.0）及 Electron Packager（BSD-2-Clause）。间接依赖还包含 BSD-3-Clause、BlueOak-1.0.0 和 MPL-2.0 等条款。按包路径查看锁文件中的版本和许可标识，具体条件以相应版本随附的许可文本、署名和 NOTICE 文件为准。

二进制发行前请按实际打包内容收集第三方许可和署名，检查 Electron 的 LICENSE、LICENSES.chromium.html、Lucide 的完整 LICENSE 及其他随附声明。此摘要不能代替这些文件。引用平台名称用于说明兼容性，未提供平台标志、第三方素材或商标授权。
