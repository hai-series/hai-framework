# Scaffold and start the app

[Tutorial contents](tutorial.en.md) · [Next chapter](serv.en.md)

If you used `order-console` in the [quick start](README.en.md), skip to [checking the accounts](#first-run-check). To reuse `my-app`, replace `order-console` in paths and package names with `my-app` and use `myAppContract` for `orderConsoleContract`. Run one copy at a time.

For a new project, run the commands below from its parent directory. Teams can replace `latest` with a verified release.

<a id="install-cli"></a>
<a id="run-app"></a>

## Create the web app and API

```sh
pnpm dlx @h-ai/cli@latest create order-console --type fullstack --frontends web --defaults
cd order-console
pnpm exec hai --version
pnpm dev
```

Use `pnpm exec hai` for the project CLI throughout. If you added `--no-install`, run `pnpm install` in the root first.

<a id="project-layout"></a>

## Find the files you will edit

| Location | What you'll add here |
| --- | --- |
| `packages/order-console-contract/src/` | API paths, request inputs, and responses |
| `packages/order-console-serv/src/server/` | Order storage, authorization, and auditing |
| `packages/order-console-shared/src/lib/` | Order page and shared API calls |
| `apps/order-console-web/` | Web host and Vite same-origin proxy |
| `.env.dev.local` | Private local settings and initial passwords |

<a id="first-run-check"></a>

## Verify startup

Sign in at the web address printed in the terminal (default `http://127.0.0.1:4173/`). Complete the [administrator search and startup check](README.en.md#verify-sign-in). Find the initial passwords in the root `.env.dev.local`. Existing accounts keep their passwords.

| Username | Password variable | Task in this tutorial |
| --- | --- | --- |
| `admin` | `HAI_ADMIN_DEFAULT_PASSWORD` | Check that both accounts below appear in Users. |
| `business_operator` | `HAI_BUSINESS_OPERATOR_PASSWORD` | Enter and read orders. |
| `audit_admin` | `HAI_AUDIT_ADMIN_PASSWORD` | Read orders and audit events. |

The Orders menu will appear after you wire up permissions, endpoints and the page. Stop the servers with `Ctrl+C`. Restart with `pnpm dev` after editing server code.

[Next chapter, create a table and add the order API](serv.en.md)
