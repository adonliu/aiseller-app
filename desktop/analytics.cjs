const { analyticsOAuth } = require("./direct.cjs");
const { recordMetrics } = require("./campaign.cjs");
const { randomUUID } = require("node:crypto");
const sixHours = 6 * 3600000;
async function fetchJson(url, options) {
  let r;
  try {
    r = await fetch(url, {
      ...options,
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(30000),
    });
  } catch {
    throw Error("无法连接 Google，请稍后重试");
  }
  if (!r.ok)
    throw Error(
      r.status === 403
        ? "请确认已启用 Analytics Data API 且账号有该媒体资源的查看权限"
        : r.status === 401 || r.status === 400
          ? "请检查 GA4 媒体资源 ID 和授权，必要时重新连接"
          : "Google 暂未返回报表，请稍后重试",
    );
  try {
    return await r.json();
  } catch {
    throw Error("Google 返回的报表无法读取");
  }
}
async function report(config, token, start, cids, event) {
  const dimensions = [
    "sessionManualCampaignName",
    "sessionManualAdContent",
  ].map((name) => ({ name }));
  const filter = {
    filter: {
      fieldName: dimensions[0].name,
      inListFilter: {
        values: cids.map((id) => "as_" + id),
        caseSensitive: true,
      },
    },
  };
  const dimensionFilter = event
    ? {
        andGroup: {
          expressions: [
            filter,
            {
              filter: {
                fieldName: "eventName",
                stringFilter: {
                  matchType: "EXACT",
                  caseSensitive: true,
                  value: event,
                },
              },
            },
          ],
        },
      }
    : filter;
  const data = await fetchJson(
    "https://analyticsdata.googleapis.com/v1beta/properties/" +
      config.property +
      ":runReport",
    {
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        dimensions,
        metrics: [{ name: event ? "eventCount" : "sessions" }],
        dateRanges: [{ startDate: start, endDate: "today" }],
        dimensionFilter,
        limit: "100000",
      }),
    },
  );
  if (
    data.rowCount > (data.rows || []).length ||
    data.metadata?.dataLossFromOtherRow
  )
    throw Error("报表不完整，未覆盖已有数据");
  const map = new Map();
  for (const row of data.rows || []) {
    const key = row.dimensionValues.map((x) => x.value).join("/"),
      n = Number(row.metricValues[0]?.value);
    if (!Number.isSafeInteger(n) || n < 0) throw Error("报表包含无效数值");
    map.set(key, (map.get(key) || 0) + n);
  }
  return { map, restricted: !!data.metadata?.subjectToThresholding };
}

function makeAnalytics({ read, write, encrypt, decrypt, open, choose }) {
  const controllers = new Map();
  const all = () => read("analytics") || {};
  const jobs = () => read("direct-jobs") || [];
  const info = (pid) => {
    const a = all()[pid];
    if (!a) return { connected: false };
    return {
      connected: true,
      property: a.property,
      event: a.event,
      last: a.last,
      message: a.message,
      count: a.count,
    };
  };
  function put(pid, patch) {
    const a = all();
    a[pid] = { ...a[pid], ...patch };
    write("analytics", a);
  }
  function remove(pid) {
    controllers.get(pid)?.abort();
    const a = all();
    if (Object.hasOwn(a, pid)) {
      delete a[pid];
      write("analytics", a);
    }
    return info(pid);
  }
  async function refresh(pid, config, token) {
    const saved = all()[pid];
    const matches = jobs().filter(
      (j) =>
        j.pid === pid &&
        j.campaign?.tracking &&
        j.rows.some((r) => r.state === "PUBLISHED"),
    );
    const ids = [...new Set(matches.map((j) => j.campaign.id))];
    const dates = matches.map((j) => Date.parse(j.date));
    const start = new Date(Math.min(Date.now(), ...dates) - 86400000)
      .toISOString()
      .slice(0, 10);
    if (!token) {
      const secret = JSON.parse(decrypt(config.secret));
      const auth = await fetchJson("https://oauth2.googleapis.com/token", {
        body: new URLSearchParams({ ...secret, grant_type: "refresh_token" }),
      });
      token = auth.access_token;
    }
    if (!token) throw Error("请重新连接 Google Analytics");
    const results = new Map();
    for (let i = 0; i < Math.max(1, ids.length); i += 60) {
      const chunk = ids.length ? ids.slice(i, i + 60) : ["validation"];
      const visits = await report(config, token, start, chunk);
      const signups = await report(config, token, start, chunk, config.event);
      for (const j of matches.filter((j) => chunk.includes(j.campaign.id))) {
        const cid = j.campaign.id;
        for (const r of j.rows) {
          if (r.state !== "PUBLISHED") continue;
          const key = "as_" + cid + "/" + r.ref;
          if (!visits.map.has(key) && !signups.map.has(key)) continue;
          if (!results.has(cid)) results.set(cid, []);
          results
            .get(cid)
            .push({
              ref: r.ref,
              visits: visits.map.get(key) ?? null,
              signups: signups.map.get(key) ?? (signups.restricted ? null : 0),
            });
        }
      }
    }
    if (
      controllers.get(pid)?.signal.aborted ||
      saved?.id !== all()[pid]?.id ||
      !read("workspace").projects.some((p) => p.id === pid)
    )
      throw Error("同步已取消");
    const list = jobs();
    let count = 0;
    for (const [cid, rows] of results) {
      recordMetrics(list, { pid, cid, rows }, "GA4");
      count += rows.length;
    }
    if (count) write("direct-jobs", list);
    put(pid, {
      ...config,
      last: Date.now(),
      attempt: Date.now(),
      message: "",
      count,
    });
    return info(pid);
  }
  async function handle({ pid, action, property, event }) {
    if (!read("workspace")?.projects.some((p) => p.id === pid))
      throw Error("找不到产品");
    if (action === "info") return info(pid);
    if (action === "cancel") {
      controllers.get(pid)?.abort();
      return info(pid);
    }
    if (action === "remove") return remove(pid);
    if (controllers.has(pid)) throw Error("正在同步，请稍后再试");
    const controller = new AbortController();
    controllers.set(pid, controller);
    try {
      if (action === "connect") {
        if (
          !/^\d{1,20}$/.test(property) ||
          !/^[a-zA-Z][a-zA-Z_0-9]{0,39}$/.test(event)
        )
          throw Error("请输入数字媒体资源 ID 和有效的注册事件名");
        const client = await choose();
        if (!client || controller.signal.aborted) return info(pid);
        const auth = await analyticsOAuth(client, open, controller.signal);
        if (!auth.refresh_token || !auth.access_token)
          throw Error("未获得持续读取权限，请重新授权");
        return await refresh(
          pid,
          {
            id: randomUUID(),
            property,
            event,
            secret: encrypt(
              JSON.stringify({ ...client, refresh_token: auth.refresh_token }),
            ),
          },
          auth.access_token,
        );
      }
      const config = all()[pid];
      if (action !== "sync" || !config)
        throw Error("请先连接 Google Analytics");
      try {
        return await refresh(pid, config);
      } catch (e) {
        if (all()[pid]?.id === config.id)
          put(pid, { attempt: Date.now(), message: e.message.slice(0, 170) });
        throw e;
      }
    } finally {
      controllers.delete(pid);
    }
  }
  async function tick() {
    for (const [pid, config] of Object.entries(all())) {
      if (controllers.has(pid) || Date.now() - config.attempt < sixHours)
        continue;
      if (
        !jobs().some(
          (j) =>
            j.pid === pid &&
            j.campaign?.tracking &&
            j.rows.some((r) => r.state === "PUBLISHED"),
        )
      )
        continue;
      await handle({ pid, action: "sync" }).catch(() => {});
    }
  }
  return { handle, tick, remove };
}
module.exports = { makeAnalytics };
