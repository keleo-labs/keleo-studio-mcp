## Keleo Studio MCP

This local MCP server gives agents tools to read and upload Keleo Studio library content. It runs through stdio and supports the existing Google Apps Script deployment or a REST deployment with the same library responses.

## Ask Codex for a report

Install **Keleo Reporting**, then open a Codex chat in your project and describe what you want the agent to produce. You can name a practice or method, give a rough hint or leave the choice to the agent.

- "Write a platform readiness report using Platform Adoption Essentials."
- "Review this rollout plan using something from the platform adoption library."
- "Compare these two deployment options and suggest a method for the analysis."

The agent resolves named sources and searches Studio or the local library when you give it a hint or leave the choice open. It recommends a fit, shows you a brief plan and handles retrieval, drafting and checks after you approve. The agent runs the bundled utilities and returns the report in your project.

### Install Keleo Reporting

Extract the plugin ZIP and run `codex plugin marketplace add /path/to/extracted-marketplace` once. In Codex desktop, install **Keleo Reporting** from that marketplace. You need Node.js 20+ and Python 3.9+ on macOS or Linux. The plugin bundles its dependencies from the Keleo project.

For published content, make the Studio settings below available to Codex before launching it. If Studio requires browser sign-in, the agent can open the sign-in page for you. You can also give the agent a local bundle. [Studio connection settings](#connect-to-studio)

## Connect to Studio

Set the environment variables for your Studio backend. The installed plugin picks them up from Codex.

| Backend | Required configuration |
|---|---|
| Apps Script (default) | `KELEO_STUDIO_URL=https://script.google.com/macros/s/.../exec` |
| REST with OAuth | `KELEO_STUDIO_BACKEND=rest`, `KELEO_STUDIO_AUTH=oauth`, `KELEO_STUDIO_URL`, `KELEO_STUDIO_OIDC_ISSUER`, `KELEO_STUDIO_OAUTH_CLIENT_ID`, `KELEO_STUDIO_OAUTH_SCOPES` |
| REST with bearer token | `KELEO_STUDIO_BACKEND=rest`, `KELEO_STUDIO_AUTH=bearer`, `KELEO_STUDIO_URL`, `KELEO_STUDIO_TOKEN` |
| REST without authentication | `KELEO_STUDIO_BACKEND=rest`, `KELEO_STUDIO_AUTH=none`, `KELEO_STUDIO_URL` |

For REST, set `KELEO_STUDIO_URL` to the API base path, such as `https://studio.example/api/`. REST authentication mode is required; the server never switches modes after an authentication failure. HTTPS is required except for a loopback development URL. The server does not write tokens to disk or include them in tool responses.

### Set up the standalone MCP

To run the server outside the plugin, use Node.js 20 or later and run `npm install` from this checkout. Configure your MCP client to launch `node` with the absolute path to `src/server.js`.

For Codex with Apps Script, run `codex mcp add keleo-studio --env KELEO_STUDIO_URL=YOUR_EXEC_URL -- node /absolute/path/to/keleo-studio-mcp/src/server.js`, then reload the connection. A REST bearer configuration uses the same command with the REST settings supplied as additional `--env` values.

## Authentication

For Apps Script, call `start_auth`. Keleo Studio opens in your browser, calls its `getPersonalApiToken` function and posts the token to a one-time callback on `127.0.0.1`. If the deployment lacks that bridge, use `start_auth_manual` to paste a token. Apps Script tokens remain in process memory for up to 50 minutes.

For REST OAuth, call `start_auth` and complete sign-in in the browser. The server discovers the authorization and token endpoints from the configured OIDC issuer, uses authorization code with PKCE and receives the code through a one-time loopback callback. Register the MCP client as a public client that accepts a loopback redirect URI with a variable port. Configure scopes that let its access token call the library API. The server refreshes the access token when the provider issues a refresh token; otherwise, sign in again when it expires.

For REST bearer mode, the server sends `KELEO_STUDIO_TOKEN` in an `Authorization: Bearer` header. For REST `none` mode, it sends no authorization header. These modes need no browser handoff. `auth_status` reports readiness, but the API can still reject an operation. Remove or change a configured bearer token in your MCP environment and restart the server to change it.

## Tools and REST contract

`list_packages`, `get_package`, `get_download_url`, `list_documents`, `get_document`, `get_openapi` and `upload_package` are available in every mode. `auth_status` is also always available. `start_auth` and `clear_auth` appear for Apps Script and REST OAuth; `start_auth_manual` appears only for Apps Script.

Apps Script keeps its `?api=` routing and base64 text upload. The REST backend must implement the following resource routes and return the same JSON shapes as Apps Script:

| Tool | REST request |
|---|---|
| `list_packages` | `GET /packages` |
| `get_package` | `GET /packages/{slug}` |
| `get_download_url` | `GET /packages/{slug}/download` |
| `list_documents` | `GET /documents?kind=...` (optional filter) |
| `get_document` | `GET /documents/{bundle}/{path}` (the path can contain subdirectories) |
| `get_openapi` | `GET /openapi.json` |
| `upload_package` | `POST /packages` with raw `.keleo` bytes and `Content-Type: application/zip` |

The REST implementation must return JSON for these operations, including `{ "bundles": [...] }` for package lists, `{ "downloadUrl": "..." }` for download URLs and `{ "bundle": { ... } }` for uploads. Errors may use JSON or `application/problem+json`. The MCP validates the local `.keleo` file and its 50 MB size limit before upload. The REST service itself is a separate implementation.

## Reporting prompts for other MCP clients

Clients that support MCP prompts can choose `method-based-report`, `reference-architecture`, `project-plan`, `decision-analysis`, `document-review` or `team-meeting`. Both `subject` and `source` are optional. A source can be a practice or method name, a hint, a bundle slug, a local input path or a meeting series. The prompts guide source selection. The installed plugin provides the workflow and utilities that produce the report.

## Build the plugin from source

For maintainers, the build uses pinned Git revisions from sibling `keleo-pgen-llm` and `keleo-language` checkouts. If they are elsewhere, pass `--pgen /path/to/keleo-pgen-llm --language /path/to/keleo-language` after the script separator. Choose a fresh output directory with `--out` for a repeat build.

```sh
npm ci
npm run build:reporting
npm run check:reporting
```

The generated marketplace directory can be shared as a unit. Team meetings and schema validation use a dedicated Python virtual environment. Mermaid-backed diagrams require `npx` and access to Mermaid CLI. Google Workspace retrieval, publishing and feedback submission use their own connectors.

## Verify

Run `npm test` for local API, authentication and MCP protocol tests. Run `npm run check:reporting` after building to verify the packaged server against a mock Studio and exercise the reporting utilities in a separate workspace. The check uses the system `zip` utility to create a local bundle fixture. For a deployed backend, set its environment variables and run `npm run check:live`. The live check calls `list_packages` and prints the package count without printing credentials.

## Migration

Existing Apps Script configurations continue to work without new environment variables. Version 3.0.0 introduced the Apps Script browser token bridge. Version 3.1.0 adds REST mode and its explicit authentication setting. Version 3.2.0 adds the six reporting prompts. Version 3.3.0 adds support for practice and method hints and makes source discovery part of the prompts.
