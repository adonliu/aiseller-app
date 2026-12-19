const { tr } = require("../shared/locale.mjs");
const { randomUUID } = require("node:crypto");
const { createMcpBridge } = require("./mcp-server.cjs");

// Only the main process needs the access token. The renderer requests a
// particular setup action, never an arbitrary deep link or shell command.
function createMcpHost({ workspace, getWindow, dialog, clipboard, shell }) {
  let reviewing = false;
  let pending;
  function getProject(id) {
    const state = workspace();
    return state?.current === id
      ? state.projects.find((p) => p.id === id)
      : null;
  }
  const bridge = createMcpBridge({
    getProject,
    async saveDraft({ pid, title, body }) {
      const win = getWindow();
      const { token } = bridge.status();
      const product = getProject(pid);
      if (!product || !token || reviewing || !win || win.isDestroyed())
        return false;
      reviewing = true;
      try {
        const { response } = await dialog.showMessageBox(win, {
          type: "question",
          message:
            tr("允许外部 AI 为「") + product.name + tr("」保存一篇草稿吗？"),
          detail:
            tr("仅加入「记录 → 内容」，不会发布。\n\n") +
            title +
            "\n\n" +
            body.slice(0, 450) +
            (body.length > 450 ? "…" : ""),
          buttons: [tr("取消"), tr("保存草稿")],
          cancelId: 0,
          defaultId: 0,
        });
        if (
          response !== 1 ||
          win.isDestroyed() ||
          !getProject(pid) ||
          bridge.status().token !== token
        )
          return false;
        // The renderer owns workspace updates. Wait for its normal save to
        // finish so that an unrelated edit can't overwrite an imported draft.
        const id = randomUUID();
        return await new Promise((resolve) => {
          const timeout = setTimeout(() => finish({ id, saved: false }), 10000);
          pending = { id, resolve, timeout };
          win.webContents.send("mcp-draft", { id, pid, title, body });
        });
      } finally {
        reviewing = false;
      }
    },
  });
  function finish({ id, saved }) {
    if (!pending || pending.id !== id) return;
    clearTimeout(pending.timeout);
    pending.resolve(saved === true);
    pending = null;
  }
  function status() {
    const { enabled, connected, pid } = bridge.status();
    return enabled ? { enabled, connected, pid } : { enabled: false };
  }
  function stop() {
    if (pending) finish({ id: pending.id, saved: false });
    bridge.stop();
    return status();
  }
  async function start(pid) {
    if (!getProject(pid)) throw Error(tr("请先保存当前产品，再开启连接"));
    await bridge.start(pid);
    if (!getProject(pid)) return stop();
    return status();
  }
  async function setup(action) {
    const { enabled, url, token } = bridge.status();
    if (!enabled) throw Error(tr("请先开启外部 AI 访问"));
    const headers = { Authorization: "Bearer " + token };
    if (action === "cursor") {
      const config = Buffer.from(JSON.stringify({ url, headers })).toString(
        "base64",
      );
      try {
        await shell.openExternal(
          "cursor://anysphere.cursor-deeplink/mcp/install?name=aiseller&config=" +
            encodeURIComponent(config),
        );
      } catch {
        throw Error(tr("未能打开 Cursor，请确认已安装，或使用手动配置"));
      }
      return;
    }
    const values = {
      codex:
        '[mcp_servers.aiseller]\nurl = "' +
        url +
        '"\nhttp_headers = { Authorization = "' +
        headers.Authorization +
        '" }\n',
      json: JSON.stringify(
        { mcpServers: { aiseller: { url, headers } } },
        null,
        2,
      ),
      claude:
        "claude mcp add --transport http aiseller " +
        url +
        ' --header "Authorization: ' +
        headers.Authorization +
        '"',
      url,
      authorization: headers.Authorization,
    };
    if (!Object.hasOwn(values, action)) throw Error(tr("请选择连接方式"));
    clipboard.writeText(values[action]);
  }
  return { status, start, stop, finish, setup };
}
module.exports = { createMcpHost };
