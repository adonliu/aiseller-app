const { randomUUID, createHash } = require("node:crypto");
const { adaptDirect } = require("./prepare.cjs");
const { website } = require("./quick-source.cjs");
const sites = require("../shared/platforms.json");

const metrics = ["impressions", "clicks", "visits", "signups"];
function requireThat(pass, message) {
  if (!pass) throw Error(message);
}
function campaignPreview(
  plan,
  accounts,
  checkTargets,
  product,
  now = Date.now(),
) {
  const { cid, pid, entries, goal, tracking } = plan;
  requireThat(product?.id === pid && !product.demo, "请先选择真实产品");
  requireThat(
    /^[a-f0-9]{16}$/.test(cid) &&
      typeof goal === "string" &&
      goal.length <= 450,
    "请重新打开推广计划",
  );
  requireThat(
    Array.isArray(entries) && entries.length >= 1 && entries.length <= 30,
    "每轮可安排 1 至 30 次发布",
  );
  const url = product.url ? website(product.url).href : "";
  const name = product.name;
  let prev = 0,
    count = 0;
  const seen = new Set();
  const batches = entries.map(({ date, rows, topic }, i) => {
    const t = Date.parse(date);
    requireThat(
      Number.isFinite(t) && t > now && (!prev || t - prev >= 20 * 3600000),
      "时间已过或过于密集，请重新选择首发时间",
    );
    prev = t;
    requireThat(
      Array.isArray(rows) &&
        rows.length > 0 &&
        rows.length <= 30 &&
        new Set(rows.map((r) => r.id)).size === rows.length,
      "请核对每次发布的账号",
    );
    checkTargets(
      "direct",
      pid,
      rows.map((r) => r.id),
    );
    return {
      date: new Date(t).toISOString(),
      topic: String(topic || "").slice(0, 80),
      rows: rows.map(({ id, body, key }, j) => {
        const a = accounts.find((x) => x.id === id);
        requireThat(
          a?.identifier === key &&
            a.supported &&
            !a.manual &&
            sites[key]?.limit &&
            !a.disabled,
          "此账号暂不能自动发布文字，请重新选择",
        );
        requireThat(
          typeof body === "string" && body.trim() && body.length <= 10000,
          "请补充或精简正文",
        );
        const ref = "d" + (i + 1) + "-" + (j + 1);
        const target = url && new URL(url);
        if (target && tracking)
          target.search = new URLSearchParams({
            utm_source: key,
            utm_medium: "social",
            utm_campaign: "as_" + cid,
            utm_content: ref,
          }).toString();
        const caption = body.trim() + (target ? "\n\n" + target.href : "");
        const unique = JSON.stringify([id, body.trim()]);
        requireThat(!seen.has(unique), "同一账号有重复的文案，请调整后再安排");
        seen.add(unique);
        count++;
        const row = adaptDirect(a, null, { caption });
        const fingerprint = createHash("sha256")
          .update(JSON.stringify([pid, id, t, body.trim(), url]))
          .digest("hex");
        return {
          ...row,
          ref,
          link: target?.href || "",
          fingerprint,
          warning:
            row.warning || (row.cut ? "文案和链接超出长度，请缩短正文" : ""),
        };
      }),
    };
  });
  const summary = {
    cid,
    pid,
    name,
    goal,
    tracking: !!(tracking && url),
    url,
    batches,
    count,
  };
  return {
    ...summary,
    digest: createHash("sha256").update(JSON.stringify(summary)).digest("hex"),
  };
}
function enqueueCampaign(plan, preview, jobs) {
  requireThat(
    plan.digest === preview.digest,
    "内容、产品或账号已变化，请重新预览",
  );
  requireThat(
    !jobs.some((j) => j.campaign?.id === preview.cid),
    "本轮已安排，请查看推广效果",
  );
  const prior = new Set(
    jobs.flatMap((j) =>
      j.rows
        .filter((r) => !["CANCELLED", "FAILED"].includes(r.state))
        .map((r) => r.fingerprint),
    ),
  );
  const created = preview.batches.map((batch, i) => {
    for (const row of batch.rows) {
      requireThat(!row.warning && !row.cut, row.warning || "请先处理内容提示");
      requireThat(
        !prior.has(row.fingerprint),
        "该时间已安排相同内容，请检查排期",
      );
    }
    return {
      id: randomUUID(),
      type: "schedule",
      format: "text",
      base: "此 Mac",
      pid: preview.pid,
      name: preview.name + " · " + batch.topic,
      date: batch.date,
      campaign: {
        id: preview.cid,
        day: i + 1,
        goal: preview.goal,
        topic: batch.topic,
        tracking: preview.tracking,
        created: Date.now(),
      },
      rows: batch.rows.map((row) => ({ ...row, state: "WAITING" })),
    };
  });
  return [...created, ...jobs];
}
function manageCampaign(jobs, { pid, cid, op, start }, now = Date.now()) {
  const selected = jobs.filter((j) => j.pid === pid && j.campaign?.id === cid);
  requireThat(
    selected.length && ["pause", "resume", "cancel"].includes(op),
    "找不到这轮推广",
  );
  const pending = selected
    .filter((j) => j.rows.some((r) => ["PAUSED", "WAITING"].includes(r.state)))
    .sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  requireThat(pending.length, "没有尚未执行的排期");
  if (op === "resume") {
    requireThat(
      pending.some((j) => j.rows.some((r) => r.state === "PAUSED")),
      "计划正在执行",
    );
    if (start) {
      const first = new Date(start),
        prior = new Date(pending[0].date);
      requireThat(first.getTime() > now, "请选择未来的恢复时间");
      for (const j of pending) {
        const date = new Date(first);
        date.setDate(
          date.getDate() + Math.round((Date.parse(j.date) - prior) / 86400000),
        );
        j.date = date.toISOString();
      }
    } else
      requireThat(
        Date.parse(pending[0].date) > now,
        "已有排期错过，请选择新的首发时间",
      );
  }
  for (const job of pending)
    for (const row of job.rows) {
      if (["PAUSED", "WAITING"].includes(row.state)) {
        row.state = { pause: "PAUSED", resume: "WAITING", cancel: "CANCELLED" }[
          op
        ];
        delete row.error;
      }
    }
}
function recordMetrics(jobs, { cid, pid, rows }, source = "manual") {
  const selected = jobs
    .filter((j) => j.pid === pid && j.campaign?.id === cid)
    .flatMap((j) => j.rows);
  requireThat(
    Array.isArray(rows) && rows.length && rows.length <= selected.length,
    "找不到这轮推广的归因记录",
  );
  const seen = new Set();
  for (const input of rows) {
    const row = selected.find((r) => r.ref === input.ref);
    requireThat(row && !seen.has(row.ref), "存在重复或未知的内容编号");
    requireThat(row.state === "PUBLISHED", "只可为已发布内容记录数据");
    seen.add(row.ref);
    const next = { ...row.metrics };
    for (const key of metrics)
      if (Object.hasOwn(input, key)) {
        const n = input[key];
        requireThat(
          n === null || (Number.isSafeInteger(n) && n >= 0 && n <= 1e12),
          "请填写非负整数，未知指标请留空",
        );
        if (n == null) delete next[key];
        else next[key] = n;
        row.sources = { ...row.sources, [key]: n == null ? undefined : source };
      }
    row.metrics = next;
    row.measuredAt = Date.now();
    row.source = source;
  }
}
module.exports = {
  campaignPreview,
  enqueueCampaign,
  manageCampaign,
  recordMetrics,
};
