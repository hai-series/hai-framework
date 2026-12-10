# Quickstart

Create and run a web app with sign-in. By the end, you can sign in to the admin console and locate the pages, backend, and shared API contract in the generated project.

<a id="prerequisites"></a>

## Prerequisites

Install Git, a browser, Node.js `^22.23.4 || ^24.22.1 || ^26.12.1`, and pnpm `>=12.11.2`. Make sure your machine can reach the npm registry. In Windows PowerShell, use `pnpm.cmd` for the commands below. [Environment requirements](../overview/environment.en.md)

<a id="create-project"></a>

## Create and run the project

Run the following commands in the directory where you want to create the project. The CLI creates `my-app`, installs dependencies, and initializes Git. This example uses the Fullstack template with a web client.

```sh
pnpm dlx @h-ai/cli@latest create my-app --type fullstack --frontends web --defaults
cd my-app
pnpm dev
```

`pnpm dev` starts the web development server and the Serv backend. The local defaults use SQLite and an in-memory cache. Open the web address shown in the terminal.

<a id="verify-sign-in"></a>

## Verify sign-in

1. Open the project's `.env.dev.local` file in an editor and read the value of `HAI_ADMIN_DEFAULT_PASSWORD`. The CLI generates this password and keeps it in the private local environment file.
2. Open the web address in your browser and sign in as `admin` with that password.
3. Open the user management page from the sidebar and check that the list loads. Reload and confirm that you are still signed in.

If the browser reports an API connection error, check the terminal running `pnpm dev`. Serv listens on `127.0.0.1:3000` by default. Check the health endpoint from another terminal.

```sh
curl --fail --silent --show-error http://127.0.0.1:3000/health
```

When you're done, press `Ctrl+C` in the terminal running `pnpm dev` to stop the development servers.

<a id="project-layout"></a>

## Explore the generated project

| Directory | Contents |
| --- | --- |
| `apps/my-app-web/` | Web application entry point and development proxy for Serv. |
| `packages/my-app-contract/` | API definitions shared by the client and backend. |
| `packages/my-app-serv/` | Service startup, route implementations, and permission checks. |
| `packages/my-app-shared/` | Shared pages and typed API calls. |

<a id="build-an-order-operations-console"></a>
<a id="where-to-start"></a>
<a id="extend-the-same-order-workflow"></a>
<a id="next-steps"></a>

## Next steps

- Add your own pages and endpoints. [Pages and APIs](../development/frontend-backend.en.md)
- Build a complete example with data, authorization, and AI. [Order console tutorial](tutorial.en.md)
- Explore other templates and CLI options. [Framework overview](../overview/README.en.md#application-structure) · [CLI reference](../function/cli.en.md)
