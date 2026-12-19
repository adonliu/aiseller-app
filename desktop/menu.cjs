const { Menu } = require("electron");
const { tr } = require("../shared/locale.mjs");

// Keep native keyboard shortcuts and macOS text editing behavior.
const separator = { type: "separator" };
const item = (role, label) => ({ role, label: tr(label) });
function updateMenu() {
  const template = [
    {
      label: "AISeller",
      submenu: [
        item("about", "关于 AISeller"),
        separator,
        item("services", "服务"),
        separator,
        item("hide", "隐藏 AISeller"),
        item("hideOthers", "隐藏其他应用"),
        item("unhide", "全部显示"),
        separator,
        item("quit", "退出 AISeller"),
      ],
    },
    {
      label: tr("编辑"),
      submenu: [
        item("undo", "撤销"),
        item("redo", "重做"),
        separator,
        item("cut", "剪切"),
        item("copy", "复制"),
        item("paste", "粘贴"),
        item("pasteAndMatchStyle", "粘贴并匹配样式"),
        item("delete", "删除"),
        item("selectAll", "全选"),
        separator,
        item("startSpeaking", "开始朗读"),
        item("stopSpeaking", "停止朗读"),
      ],
    },
    {
      label: tr("显示"),
      submenu: [
        item("reload", "重新加载"),
        item("forceReload", "强制重新加载"),
        item("toggleDevTools", "切换开发者工具"),
        separator,
        item("resetZoom", "实际大小"),
        item("zoomIn", "放大"),
        item("zoomOut", "缩小"),
        separator,
        item("togglefullscreen", "切换全屏"),
      ],
    },
    {
      role: "windowMenu",
      label: tr("窗口"),
      submenu: [
        item("minimize", "最小化"),
        item("zoom", "缩放"),
        item("close", "关闭"),
        separator,
        item("front", "前置全部窗口"),
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}
module.exports = { updateMenu };
