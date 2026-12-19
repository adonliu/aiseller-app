const { contextBridge, ipcRenderer, webUtils } = require("electron");
contextBridge.exposeInMainWorld("desk", (name, data) =>
  ipcRenderer.invoke("desk", name, data),
);

contextBridge.exposeInMainWorld("dropProduct", (file) =>
  ipcRenderer.invoke("drop-product", webUtils.getPathForFile(file)),
);
contextBridge.exposeInMainWorld("dropVideo", (pid, file) =>
  ipcRenderer.invoke("drop-video", pid, webUtils.getPathForFile(file)),
);

contextBridge.exposeInMainWorld("onMcpDraft", (receive) => {
  const listener = async (_event, item) => {
    let saved = false;
    try {
      saved = await receive(item);
    } finally {
      await ipcRenderer.invoke("desk", "mcpDraftResult", {
        id: item.id,
        saved,
      });
    }
  };
  ipcRenderer.on("mcp-draft", listener);
  return () => ipcRenderer.removeListener("mcp-draft", listener);
});
