const { test } = require("node:test"),
  assert = require("node:assert/strict");
const fs = require("node:fs/promises"),
  os = require("node:os"),
  path = require("node:path");
const cli = require("../desktop/cli.cjs");
test("Invalid CLI path is rejected", async () =>
  assert.rejects(cli.config({ id: "codex", file: "/no-such-file" })));
test("CLI version, auth, model and prompt on stdin", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "as-cli-test-"));
  t.after(() => fs.rm(dir, { recursive: true }));
  const file = path.join(dir, "test codex");
  await fs.writeFile(
    file,
    `#!/bin/sh
case "$1" in
 --version) echo "codex-cli 1.2.3";;
 login) echo "Logged in";;
 debug) echo '{"models":[{"slug":"my-model"}]}';;
 exec) cat;;
esac
`,
    { mode: 0o700 },
  );
  const c = await cli.config({ id: "codex", file, model: "my-model" });
  assert.deepEqual((await cli.probe(c)).models, ["my-model"]);
  assert.equal((await cli.probe(c)).auth, "已登录");
  assert.match(await cli.generate(c, "Hello World"), /Hello World/);
});
test("ACP config discovery and single-turn text", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "as-acp-test-"));
  t.after(() => fs.rm(dir, { recursive: true }));
  const file = path.join(dir, "client");
  await fs.writeFile(
    file,
    `#!${process.execPath}
 if(process.argv.includes('--version')){console.log('1.2.3');process.exit(0)}
 const send=x=>console.log(JSON.stringify(x))
 require('node:readline').createInterface({input:process.stdin}).on('line',s=>{
 const {id,method}=JSON.parse(s)
 if(method==='session/prompt')send({method:'session/update',params:{update:{sessionUpdate:'agent_message_chunk',content:{type:'text',text:'done'}}}})
 send({id,result:{sessionId:'123',configOptions:[{id:'model',options:[{value:'demo'}]}]}})
 })`,
    { mode: 0o700 },
  );
  const c = { id: "dsh", file, model: "demo" };
  assert.deepEqual((await cli.probe(c, true)).models, ["demo"]);
  assert.equal(await cli.generate(c, "Hello World"), "done");
});
