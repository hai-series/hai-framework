# Quick start

Sign in as an administrator, find your own account in **Users**, and follow the query from the page to the API and database. You can run the whole example on one computer with the default SQLite database and in-memory cache.

[简体中文](README.md) · [日本語](README.ja.md)

<a id="prerequisites"></a>

## 1. Check your tools

Open a terminal and check the tools below. You also need a browser and access to the npm registry. In Windows PowerShell, use `pnpm.cmd` and `curl.exe`.

```sh
node --version
pnpm --version
git --version
```

Use Node.js `^22.23.4 || ^24.22.1 || ^26.12.1` and pnpm 12.11.2 or later. For example, if you use Node.js 24, choose 24.22.1 or newer in that series. [Requirements and versions](../overview/environment.en.md#development-tools)

<a id="create-project"></a>

## 2. Create a project and start two servers

Run these commands in the parent directory for your project. To continue with the order tutorial, use `order-console` in both places where you see `my-app`.

```sh
pnpm dlx @h-ai/cli@latest create my-app --type fullstack --frontends web --defaults
cd my-app
pnpm dev
```

`dlx` runs the CLI without a global installation. The `fullstack` template puts the client, API server and shared API definitions in one workspace. `--frontends web` selects just the web client. `--defaults` accepts the default options. The CLI installs dependencies and initializes Git.

From the project root, `pnpm dev` compiles the API definitions and translations, then starts both servers in parallel. Leave the terminal open and wait for both.

| Where to look | Expected result |
| --- | --- |
| [Web app](http://127.0.0.1:4173/) | Vite serves the sign-in page. Use the web address printed by your terminal. |
| [Serv health check](http://127.0.0.1:3000/health) | The API server responds with `{"status":"ok"}`. |

<a id="verify-sign-in"></a>

## 3. Sign in and find your account

1. Open `.env.dev.local` at the project root in an editor. Copy the value of `HAI_ADMIN_DEFAULT_PASSWORD` without the surrounding quotes. Keep this file private and out of Git.
2. Open the web app and sign in as `admin` with that password. You can defer the introductory tour.
3. Open **Users** and search for `admin`. Find the exact username `admin` in the results. Reload the page and check that you still have access. This exercise checks authentication, permissions and a database read.

![Users and four initial accounts in order-console before searching (Chinese UI)](../images/fullstack-users-list.png)

<a id="project-layout"></a>

## 4. Trace the query

Open the Network panel in your browser's developer tools, filter for `users/list`, and repeat the search. Look for `POST /api/v1/admin/users/list`. The browser contacts the web origin and Vite forwards `/api` to Serv. The template encrypts the payload at the application layer.

| Question | Where to look |
| --- | --- |
| What happens when I search? | `packages/my-app-shared/src/lib/pages/users.svelte` displays the list. In the same library, `loadUsers()` in `stores/management-store.svelte.ts` calls `managementApi.admin.users.list()`. |
| Who defines the request and response? | `packages/my-app-contract/src/admin-contract.ts` declares the method, path, input and output. This shared definition is the contract. |
| Who authorizes the query? | `packages/my-app-serv/src/server/procedures/admin-procedures.ts` checks `app.users.manage` before calling `iam.user.listUsers()`. |
| Where is the account stored? | The service's `config/_db.yml` selects SQLite. The default file is `packages/my-app-serv/data/app.db`. Accounts persist there. Restarting Serv clears in-memory sessions. |

<a id="troubleshooting"></a>

## Troubleshoot startup and sign-in

| Symptom | First check |
| --- | --- |
| Installation timed out after file generation | Check for `package.json` and `pnpm-workspace.yaml` in the generated directory. Once npm is reachable, run `pnpm install --prefer-offline` there to reuse cached packages, then `pnpm dev`. Keep the generated project. |
| Startup never begins | Look for the root `package.json` and `pnpm-workspace.yaml` in the current directory. Run `pnpm install` if you skipped installation. |
| A port is busy | Check for another example still running. Stop it with `Ctrl+C` in its terminal before starting this one. |
| The page loads but the API is unavailable | Run the probes below in a second terminal. If either fails, find the first Serv startup error. If both pass, compare the proxy target in `apps/my-app-web/vite.config.ts` with the Serv address. |
| The password fails | Check the project, development environment and username. The initial password applies only when the account is created. Editing the file leaves existing passwords unchanged. |

```sh
curl --fail --silent --show-error http://127.0.0.1:3000/health
curl --fail --silent --show-error http://127.0.0.1:3000/ready
```

The responses `{"status":"ok"}` and `{"status":"ready"}` confirm that the HTTP application responds. Repeat the [user search](#verify-sign-in) to check the full workflow.

<a id="build-an-order-operations-console"></a>
<a id="where-to-start"></a>
<a id="extend-the-same-order-workflow"></a>
<a id="next-steps"></a>

## Continue with this project

Press `Ctrl+C` in the original terminal to stop both servers. Run `pnpm dev` from the project root to start them again.

- Add a table, two endpoints and a page in the [order console tutorial](tutorial.en.md).
- Integrate with an existing project using [Pages and APIs](../development/frontend-backend.en.md).
- Explore [templates](../overview/README.en.md#application-structure) and [CLI options](../function/cli.en.md).
