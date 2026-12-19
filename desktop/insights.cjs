async function load(url, headers = {}) {
  const response = await fetch(url, {
    headers,
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok)
    throw Error(
      response.status === 429
        ? "平台请求过于频繁，请稍后再试"
        : "未取得读取权限或平台暂时不可用",
    );
  return response.json();
}
const clean = (s) =>
  typeof s === "string" ? s.replace(/\s+/g, " ").slice(0, 240) : "";
async function research({ query }) {
  if (
    typeof query !== "string" ||
    !query.trim() ||
    query.length > 90 ||
    /https?:|@|[\r\n]/i.test(query)
  )
    throw Error("请只输入公开的产品类别或关键词");
  const q = encodeURIComponent(query.trim());
  const results = await Promise.allSettled([
    load("https://api.github.com/search/repositories?q=" + q + "&per_page=5", {
      "User-Agent": "AISeller-Desktop",
      Accept: "application/vnd.github+json",
    }).then((r) =>
      r.items
        .filter((x) => /^[\w.-]+\/[\w.-]+$/.test(x.full_name))
        .map((x) => ({
          name: clean(x.full_name),
          detail: clean(x.description),
          count: x.stargazers_count,
          url: "https://github.com/" + x.full_name,
        })),
    ),
    load(
      "https://hn.algolia.com/api/v1/search?query=" +
        q +
        "&tags=story&hitsPerPage=6",
    ).then((r) =>
      r.hits
        .filter((x) => /^\d+$/.test(x.objectID))
        .map((x) => ({
          name: clean(x.title),
          detail: clean(x.created_at).slice(0, 10),
          count: x.num_comments,
          url: "https://news.ycombinator.com/item?id=" + x.objectID,
        })),
    ),
  ]);
  return {
    query,
    projects: results[0].value ?? null,
    discussions: results[1].value ?? null,
    checked: Date.now(),
  };
}
async function getXMetrics(jobs, { cid, pid }, credentials) {
  const candidates = jobs
    .filter((j) => j.campaign?.id === cid && j.pid === pid)
    .flatMap((j) => j.rows)
    .filter(
      (r) =>
        r.state === "PUBLISHED" &&
        r.settings.__type === "x" &&
        /^\d+$/.test(r.postId),
    );
  const rows = [];
  for (const id of new Set(candidates.map((r) => r.id))) {
    const a = await credentials(id);
    if (a.identifier !== "x") throw Error("请核对 X 账号");
    const selected = candidates.filter((r) => r.id === id);
    const url =
      "https://api.x.com/2/tweets?ids=" +
      selected.map((r) => r.postId).join(",") +
      "&tweet.fields=author_id,public_metrics,non_public_metrics";
    const data = await load(url, {
      Authorization: "Bearer " + a.secret.token,
    }).catch(() => {
      throw Error("无法读取 X 数据，请检查账号授权及 API 配额");
    });
    for (const item of data.data || []) {
      const row = selected.find((r) => r.postId === item.id);
      if (!row || String(item.author_id) !== String(a.remote)) continue;
      const impressions = item.public_metrics?.impression_count,
        clicks = item.non_public_metrics?.url_link_clicks;
      if (!Number.isSafeInteger(impressions) && !Number.isSafeInteger(clicks))
        continue;
      rows.push({
        ref: row.ref,
        ...(Number.isSafeInteger(impressions) ? { impressions } : {}),
        ...(Number.isSafeInteger(clicks) ? { clicks } : {}),
      });
    }
  }
  if (!rows.length) throw Error("未取得可匹配的 X 指标，原有数据已保留");
  return rows;
}
module.exports = { research, getXMetrics };
