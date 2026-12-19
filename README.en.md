<div align="center">

# AISeller Desktop

**Plan international campaigns with AI, manage accounts across channels, and distribute content from your Mac.**

[简体中文](./README.md)　·　**English**

<sub>v0.8.0-nc.1　 ·　macOS on Apple silicon　 ·　Electron + React</sub>

[Free for noncommercial use. Commercial use requires prior written authorization.](./LICENSE)

[Campaign workflow](#workflow)　·　[Distribution options](#distribution)　·　[Try a preview](#preview)　·　[Run the app](#start)　·　[Contribute](#contribute)

</div>

Say you’re introducing a meeting notes app to teams in a new market. On X, you might ask who owns the tasks after a meeting ends. On LinkedIn, you could show how a transcript becomes a checklist. Product Hunt needs a tagline, a description, and a first comment from the maker.

AISeller uses one product profile to prepare those drafts. Link accounts across platforms, including several on the same platform, and [choose defaults](./src/targets.jsx) for each product. Review **the product, the destination account, and the exact post** together before publishing.

> [!IMPORTANT]
> This repository contains the **AISeller desktop client**. The workspace requires sign-in through a compatible account service. The service address is blank by default. The website, account backend, billing system, release infrastructure, and installers are outside this repository. The [local example](#preview) and simulated tests work without signing in.

<a name="workflow"></a>
## From campaign planning to multi-channel distribution

1. **Choose a market and an angle.** Start with a public product URL or a Mac app on your machine. Review the description, market, and audience. In [market research](./src/research.jsx), search GitHub projects and Hacker News discussions. A connected AI model can suggest positioning and topics based on your product and the results. Check the original sources before using those suggestions.
2. **Write for each channel.** [Quick launch](./src/quick.mjs) starts with drafts for X, LinkedIn, Bluesky, and Product Hunt. A connected model writes in the target market’s language and adapts the format, from a short hook to a product launch description. Edit or copy individual versions, or export them together. Switching the interface between English and Chinese leaves the target market and existing drafts intact.
3. **Preview and confirm delivery.** Each batch belongs to one product. Once you’ve set its defaults, type “Post to my default accounts” after a quick launch draft to see the matching accounts and copy. Check each destination, post, attachment, and time in the [preview](./src/publish.jsx) before approving the batch for immediate or scheduled delivery. Drafting and previewing do not send posts.
4. **Review results.** Check delivery receipts by account. For a series of posts, add optional UTM tags to links and import metrics manually or connect a configured GA4 property. Compare visits and signups to guide your next campaign.

**AI requires a separate connection.** Choose a supported command-line tool signed in on your Mac, a [model API](./src/providers.mjs), or an MCP tool that generates text. See [connection settings](./src/connections.jsx). Providers may charge for usage. Without AI, local templates reuse the language of your product description. They cannot translate copy or follow custom writing instructions.

<a name="distribution"></a>
## How distribution works

The [channel definitions](./shared/platforms.json) cover 16 platforms. Supported formats and the final publishing step vary by destination.

| Delivery option | What happens and what you need |
| --- | --- |
| Copy or open in a browser | You can publish manually without granting the client access to a social account. X and Bluesky can open a composer with the draft in the URL. For other platforms, copy the text and submit it yourself. |
| Publish directly from your Mac | Authorize accounts to publish text on X, LinkedIn, Bluesky, and other supported channels. YouTube and Instagram require video. Video inspection and transcoding require FFmpeg and ffprobe. Text posts need neither. |
| Finish on the platform | TikTok video uploads go to your inbox. Finish publishing in TikTok. For Product Hunt, Hacker News, and Medium, the client prepares materials for you to submit on each site. |
| Distribute video through Postiz | Optional. You need a Postiz workspace with API access and connected channel accounts. The client uploads video to Postiz, which runs scheduled jobs remotely. |

Direct posting depends on platform permissions, review requirements, and format limits. A successful upload does not guarantee a public post. Tests use simulated responses. Live publishing has not been verified on every platform.

**For recurring campaigns**, plan 1–30 days of text posts for supported direct connections and review timing in the calendar. Use the single-post workflow for videos and manual submissions. Local jobs require an awake Mac with the app running and signed in. Missed campaign jobs may pause.

<a name="preview"></a>
## Try a distribution preview

You only need Git and Node.js 24. This example uses the client’s [local templates and account matching](./src/quick.mjs) with fictional accounts. After cloning, it runs offline without npm dependencies, an AI connection, or social credentials. It sends nothing.

```sh
git clone https://github.com/adonliu/aiseller-app.git
cd aiseller-app
```

```sh
node --input-type=module <<'JS'
import { standard, quickBodies, quickSeed } from './src/quick.mjs'

const product = {
  id: 'notes', name: 'Fieldnotes', desc: 'Turn meeting notes into a checklist.',
  localLinks: ['team-x', 'company-li', 'launch-ph']
}
const accounts = [
  { id: 'team-x', identifier: 'x', supported: true },
  { id: 'company-li', identifier: 'linkedin', supported: true },
  { id: 'launch-ph', identifier: 'producthunt', supported: true, manual: true }
]
const drafts = quickBodies(product, standard).map(d => ({ ...d, pid: product.id }))
const preview = quickSeed(product, accounts, drafts)
console.log(drafts.map(d => d.platform).join(', '))
console.log(Object.keys(preview.values.variants).join(', '))
JS
```

```text
x, linkedin, bluesky, producthunt
team-x, company-li
```

The first line shows four drafts. The second lists the two accounts in the direct publishing preview. This product has no linked Bluesky account, and Product Hunt requires manual submission. Remove `'team-x'` from `localLinks` and run it again. All four drafts remain, but only `company-li` appears in the preview.

<a name="start"></a>
## Run the desktop app

Use an Apple silicon Mac, Node.js 24, and npm. Run these commands from the repository root. The initial install downloads the locked dependencies from npm and the Electron runtime through its install script.

```sh
npm ci
npm start
```

`npm start` builds the interface with Vite and launches Electron. Switch languages in the top-right corner of the sign-in screen. Development data lives in `~/Library/Application Support/AISeller-Desktop-Dev` by default. Keep it separate from your everyday workspace.

### Run simulated tests without an account service

The [default service address](./desktop/site.json) is blank. A sign-in attempt shows a configuration message and the live workspace stays locked. Close the development window and run these commands to see the simulated workflows.

```sh
npm test
npm run build
npm run test:ui
```

Unit tests cover command parsing, scheduling, account isolation, and reporting. The UI suite needs a graphical macOS session. It first launches the real sign-in screen and checks that a signed-out user cannot read workspace data. It then uses temporary profiles and synthetic accounts to exercise the workspace, quick launch, account management, campaign planning, and language switching. Test windows close automatically. Leave `AISELLER_LIVE_CHECK` unset.

<details>
<summary><strong>Connect an existing development account service</strong></summary>

If you control a compatible service already listening on local port 3000, set its origin for one launch.

```sh
AISELLER_SITE_URL=http://127.0.0.1:3000 npm start
```

Use only the scheme, hostname, and optional port. Omit the trailing slash. Development builds allow HTTP on `localhost` and `127.0.0.1` only. Other hosts require HTTPS.

The client opens `/desktop-login` or `/zh/desktop-login` in the system browser and uses PKCE with a loopback callback. The service also needs `/api/desktop/token`, `/api/desktop/jwks`, and `/api/desktop/logout`. See the [account module](./desktop/account.cjs) for the request fields, signature checks, and expiry rules. A static site alone cannot complete sign-in. Keep server signing keys out of the client.

</details>

## Where your data goes

Projects, drafts, schedules, and history stay on your Mac. Some fields are plain text. The client uses Electron `safeStorage` for refresh tokens and dedicated secret fields. Signing out locks the workspace and leaves local data on disk.

Fetching websites, calling models or MCP tools, and using social or analytics integrations can send relevant data to your chosen services. Connect only services you trust. Remove account details, logs, callback URLs, and workspace data from public reports.

<a name="contribute"></a>
## Find your first contribution

| What you want to improve | Start reading here | Test it here |
| --- | --- | --- |
| Check product-specific accounts and delivery permissions | [Account selection](./desktop/portfolio.cjs) · [Platform delivery](./desktop/social.cjs) | [Channel tests](./tests/social.test.cjs) |
| Extract better product details and draft a first post | [Source reader](./desktop/quick-source.cjs) · [Quick launch](./src/quick.mjs) | [Quick launch tests](./tests/quick.test.cjs) |
| Handle sleep, restarts, and account changes | [Schedule checks](./desktop/campaign.cjs) · [Local queue](./desktop/local.cjs) | [Campaign tests](./tests/campaign.test.cjs) |
| Translate the interface while preserving user copy | [Locale logic](./shared/locale.mjs) · [English strings](./shared/en.json) | [Language switching](./tests/language-ui.cjs) |

A useful first contribution is a pair of English and Chinese requests with a test that both produce the same channels and dates. Include a minimal reproduction and the tests you ran. See the [contributing guide](./CONTRIBUTING.md). For security concerns, follow the [private reporting instructions](./SECURITY.md).

## License and commercial authorization

This source release uses the [AISeller Desktop Noncommercial License 1.0](./LICENSE). You may study, run, modify and share the software and modified versions free of charge for noncommercial purposes only. Retain the full license, copyright and third-party notices, and identify your modifications.

**Promoting your own commercial product counts as commercial use.** Internal business operations, client campaigns, paid delivery, commercial integrations and hosting also require prior written authorization from the project maintainer [@adonliu](https://github.com/adonliu). This applies even if you charge nothing for the software itself. Downloading, registering or signing in does not grant commercial rights.

To apply, request a contact channel in [Issues](https://github.com/adonliu/aiseller-app/issues). Keep client details, contracts and keys private. A request alone does not grant permission.

This license applies only to AISeller material supplied under these terms. Previously granted rights to earlier versions remain intact. [Third-party components](./THIRD_PARTY_NOTICES.md) retain their own licenses.

Copyright © 2026 AISeller Contributors

[Back to top](#aiseller-desktop)　·　[查看简体中文版 →](./README.md)
