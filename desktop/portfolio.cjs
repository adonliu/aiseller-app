const { randomUUID } = require("node:crypto");
const fs = require("node:fs");

// Only handles created through a local file selection or drop can be used for uploads.
// Keep the source path on the desktop side, scoped to one product and route.
function makeMedia({ read, write, pick, inspect }) {
  const get = () => read("selected-media") || {};
  function key(pid, route) {
    return route + ":" + pid;
  }
  const summarize = ({ file, ...rest }) => rest;
  function validate(v) {
    if (!v) throw Error("请先选择这个产品的本地视频");
    const info = fs.statSync(v.file, { throwIfNoEntry: false });
    if (!info || info.size !== v.size || info.mtimeMs !== v.mtimeMs)
      throw Error("视频已移动或修改，请重新选择视频");
    return v;
  }
  return {
    async select(pid, route, dropped) {
      const file = dropped || (await pick());
      if (!file) return;
      if (!/\.(mp4|m4v|mov|webm)$/i.test(file) || !fs.statSync(file).isFile())
        throw Error("请选择 MP4、MOV 或 WebM 视频");
      const v = { ...(await inspect(file)), token: randomUUID() };
      write("selected-media", { ...get(), [key(pid, route)]: v });
      return summarize(v);
    },
    restore(pid, route) {
      const v = get()[key(pid, route)];
      if (v) return summarize(validate(v));
    },
    resolve({ pid, token }, route) {
      const v = get()[key(pid, route)];
      if (!v || v.token !== token)
        throw Error("该视频不属于当前产品或已更换，请重新选择");
      const { token: grant, ...metadata } = validate(v);
      return metadata;
    },
    reuse(pid, token) {
      const source = get()[key(pid, "direct")];
      if (!token || source?.token !== token) throw Error("请重新选择视频");
      const v = { ...validate(source), token: randomUUID() };
      write("selected-media", { ...get(), [key(pid, "distribution")]: v });
      return summarize(v);
    },
    clear(pid, route, token) {
      const list = get(),
        id = key(pid, route);
      if (list[id]?.token === token) {
        delete list[id];
        write("selected-media", list);
      }
    },
  };
}
function allowed(project, route, base) {
  if (route === "direct") return project.localLinks ?? project.directIds ?? [];
  if (project.remoteBase && project.remoteBase !== base) return [];
  return project.remoteLinks ?? project.distribution ?? [];
}
function checkTargets(read, route, pid, ids) {
  const project = read("workspace")?.projects.find((p) => p.id === pid);
  if (!project) throw Error("没有找到对应的产品，请切换后重试");
  const links = allowed(
    project,
    route,
    route === "distribution" ? read("postiz")?.base : null,
  );
  if (
    !Array.isArray(ids) ||
    !ids.length ||
    !ids.every((id) => links.includes(id))
  )
    throw Error(
      "发布目标未关联到「" + project.name + "」，请先在渠道账号里确认关联",
    );
}
function agenda(read, all = false) {
  const output = [];
  for (const [route, table] of [
    ["direct", "direct-jobs"],
    ["distribution", "deliveries"],
  ]) {
    for (const job of read(table) || []) {
      if (!all && job.type === "export") continue;
      for (const row of job.rows) {
        if (!all && row.state === "CANCELLED") continue;
        output.push({
          route,
          pid: job.pid,
          jobId: job.id,
          campaignId: job.campaign?.id,
          metrics: row.metrics,
          time: job.date,
          kind: job.type,
          name: job.name,
          provider: row.provider,
          account: row.name,
          state: row.state,
        });
      }
    }
  }
  return output;
}
module.exports = { makeMedia, agenda, checkTargets };
