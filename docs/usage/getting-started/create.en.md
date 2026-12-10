# Scaffold and start the app

[Tutorial contents](tutorial.en.md) · [Next chapter](serv.en.md)

Start with the generated project and verify that you can sign in. This gives you a baseline to check against after you add the order logic.

<a id="install-cli"></a>

## Get the CLI

Use a supported version of Node.js and pnpm. Check which CLI version you installed. Teams can replace `latest` with a release they have verified. The generated `package.json` also lists the Node.js and pnpm requirements.

```sh
# Check the published version, then install the CLI.
pnpm view @h-ai/cli@latest version
pnpm add -g @h-ai/cli@latest
hai --version
```

Use `pnpm.cmd` in PowerShell. [Environment requirements](../overview/environment.en.md)

<a id="run-app"></a>

## Generate the Web app and API

```sh
# Scaffold the web frontend, shared contract, and standalone API service.
hai create order-console --type fullstack --frontends web --defaults
cd order-console

# Start from the project root and open the browser address printed in the terminal.
pnpm dev
```

If you used `--no-install`, run `pnpm install` before `pnpm dev`. The default Vite development server proxies API requests to the local Serv service. If startup reports a port in use, stop the other development process using it.

<a id="project-layout"></a>

| Location | What you'll add here |
| --- | --- |
| `packages/order-console-contract/src/` | API paths, request inputs, and responses |
| `packages/order-console-serv/src/server/` | Order storage, authorization, and auditing |
| `packages/order-console-shared/src/lib/` | Order page and shared API calls |
| `apps/order-console-web/` | Web host and Vite same-origin proxy |
| `.env.dev.local` | Private local settings and initial passwords |

<a id="first-run-check"></a>

## Verify startup

```sh
# Check the HTTP listener from another terminal, then verify the page and login in a browser.
curl --fail --silent --show-error http://127.0.0.1:3000/health
```

Open the web address printed in the terminal. Sign in as `admin` using `HAI_ADMIN_DEFAULT_PASSWORD` in the project root's `.env.dev.local`. Later you'll use `HAI_BUSINESS_OPERATOR_PASSWORD` and `HAI_AUDIT_ADMIN_PASSWORD` from the same file. Keep these values in the private local environment file. Existing accounts keep their passwords.

Open user management from the sidebar. Once the list loads, refresh the page and confirm that you are still signed in. If the UI reports a connection error, look at the service terminal and the health endpoint first, then check that the web app points to the right API address. The order endpoints will reuse the template's sign-in, session refresh, and application-layer transport encryption.

[Next chapter, create a table and add the order API](serv.en.md)
