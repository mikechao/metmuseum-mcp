[![themet logo](https://upload.wikimedia.org/wikipedia/commons/thumb/7/73/The_Metropolitan_Museum_of_Art_Logo.svg/250px-The_Metropolitan_Museum_of_Art_Logo.svg.png)](https://www.metmuseum.org/)

# Met Museum MCP Server

A Model Context Protocol (MCP) server that provides access to the Metropolitan Museum of Art Collection through natural language interactions. This server lets AI models search The Met's art collection and retrieve artwork details (including images) via tool results.

> [!NOTE]
> [![Featured in MCP-Bench (NeurIPS 2025 Workshop)](https://img.shields.io/badge/MCP--Bench-NeurIPS%202025%20Workshop-blue)](https://arxiv.org/abs/2508.20453)
>
> **Academic Benchmark Selection:** Researchers from Accenture and UC Berkeley independently selected this server as one of 28 live MCP servers in [**MCP-Bench**](https://arxiv.org/abs/2508.20453) (*NeurIPS 2025 Workshop on Scaling Environments for Agents*) to evaluate tool-using LLM agents on complex, multi-step tasks.

<a href="https://glama.ai/mcp/servers/@mikechao/metmuseum-mcp"><img width="380" height="200" src="https://glama.ai/mcp/servers/@mikechao/metmuseum-mcp/badge" alt="Met Museum MCP Server" /></a>

[![MseeP.ai Security Assessment Badge](https://mseep.net/pr/mikechao-metmuseum-mcp-badge.png)](https://mseep.ai/app/mikechao-metmuseum-mcp)

## Table of Contents

- [MCP Apps](#mcp-apps)
- [Quick Start](#quick-start)
- [Example Queries](#example-queries)
- [Client Setup](#client-setup)
  - [Claude Desktop](#claude-desktop)
  - [ChatGPT](#chatgpt)
- [Tools](#tools)
- [Transports](#transports)
- [Configuration](#configuration)
- [Development](#development)
- [Contributing](#contributing)
- [License](#license)
- [Disclaimer](#disclaimer)

## MCP Apps

<p align="center">
  <a href="https://www.youtube.com/watch?v=kFxVjg-TYhM">
    <img src="https://img.youtube.com/vi/kFxVjg-TYhM/maxresdefault.jpg" alt="Watch the demo" width="80%">
  </a>
  <br>
  <a href="https://www.youtube.com/watch?v=kFxVjg-TYhM"><em>▶️ Click to watch the demo video</em></a>
</p>

This server includes interactive [MCP Apps](https://modelcontextprotocol.io/docs/extensions/apps) UI components for the [`open-met-explorer`](#4-open-met-explorer-app-open-met-explorer) and [`get-museum-object`](#3-get-museum-object-get-museum-object) tools.

## Quick Start

### Prerequisites

- [Node.js](https://nodejs.org/) v20 or later

Run the server directly with `npx` — no install required:

```bash
npx -y metmuseum-mcp
```

This starts the server using **stdio transport**, which is what most MCP desktop clients expect.

For client-specific setup, see:

- [Claude Desktop](#claude-desktop)
- [ChatGPT](#chatgpt) (requires [Streamable HTTP transport](#streamable-http-transport))

## Example Queries

Here are some questions you can ask the AI model once this server is connected:

- "Can you help me explore the works of Vincent Van Gogh?"
- "Can you help me explore the Met?"
- "Can you show me a few paintings from the Asian Art department?"
- "Can you find the painting titled 'Corridor in the Asylum'?"
- "Can you find any art that has 'cat' in the title or features 'cats'?"

## Client Setup

### Claude Desktop

#### Via MCP Bundle (MCPB)

1. Download `metmuseum-mcp.mcpb` from [Releases](https://github.com/mikechao/metmuseum-mcp/releases).
2. In [Claude Desktop](https://claude.com/downloads), go to **Settings → Desktop app** and click **Manage** next to **Extensions**. In the older layout, go to **Settings → Extensions**.
3. Open **Advanced settings**, click **Install Extension…**, and select the `.mcpb` file.

#### Via npx

Add this to your `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "met-museum": {
      "command": "npx",
      "args": [
        "-y",
        "metmuseum-mcp"
      ]
    }
  }
}
```

### ChatGPT

Connect Met Museum MCP to the ChatGPT web UI using the custom MCP server feature:

#### 1. Run the Met Museum MCP Server with Streamable HTTP Transport

```bash
npx -y metmuseum-mcp --http
```

By default, the server listens on `http://127.0.0.1:3001/mcp`.

#### 2. Create a local tunnel to expose the MCP Server to ChatGPT

Sign up and configure [ngrok](https://ngrok.com/) (the free plan works):

```bash
ngrok http http://127.0.0.1:3001 --host-header=rewrite
```

Take note of the forwarding URL:

```text
...
Forwarding                    https://john-joe-asdf.ngrok-free.dev -> http://localhost:3001
...
```

#### 3. Add the MCP Server to ChatGPT (as of December 1st, 2026)

1. Open [ChatGPT Plugins](https://chatgpt.com/plugins).
2. Click **Add**, then click **Add custom MCP Server**.
3. Fill out the form:
   - **Connection:** `https://<your-ngrok-id>.ngrok-free.dev/mcp` (your forwarding URL from Step 2 with `/mcp` appended)
   - Select **No authentication**.
   - Check **I understand and want to continue**.
   - Click **Create as plugin**.

## Tools

This server provides AI models the following tools to interact with The Met's art collection:

### 1. List Departments (`list-departments`)

Lists all valid departments at The Met.

- **Inputs:** None
- **Output:**
  ```text
  Department ID: 1, Display Name: American Decorative Arts
  Department ID: 3, Display Name: Ancient Near Eastern Art
  ...
  ```

### 2. Search Museum Objects (`search-museum-objects`)

Searches for objects in The Met based on the provided inputs.

The tool reports the full match count. The Met's search API lets you browse the first 10,000 matching objects per query. Because The Met's result order can change between requests, an object may appear on more than one page or be skipped while paging.

- **Inputs:**
  - `q` (string): Search term, e.g., `sunflowers`
  - `hasImages` (boolean, optional, default: `false`): Only return objects with images
  - `title` (boolean, optional, default: `false`): Match `q` against object titles only
  - `isHighlight` (boolean, optional, default: `false`): Only return objects designated as highlights
  - `tags` (boolean, optional, default: `false`): Only return objects that have subject keyword tags
  - `isOnView` (boolean, optional, default: `false`): Only return objects currently on view
  - `artistOrCulture` (boolean, optional, default: `false`): Match `q` against artist or culture
  - `departmentId` (number, optional): Return objects in a specific department (from `list-departments`)
  - `medium` (string, optional): Restrict search to objects with the specified medium
  - `geoLocation` (string, optional): Restrict search to objects from the specified geographic location
  - `dateBegin` (integer, optional): Start year for a date range filter (must be provided with `dateEnd`)
  - `dateEnd` (integer, optional): End year for a date range filter (must be provided with `dateBegin`)
  - `page` (integer, optional, default: `1`): 1-based page number for results
  - `pageSize` (integer, optional, default: `24`): Number of Object IDs per page (max `100`)
- **Output:**
  ```text
  Total objects found: 54
  Page: 1/3
  Object IDs: 436532, 789578, 436840, 438722,...
  ```

### 3. Get Museum Object (`get-museum-object`)

Retrieves a specific object from The Met with its open access metadata and image (when available under Open Access).

When `returnImage` is `true` and an image URL is available, the server includes the image as a base64-encoded image content block in the tool result. Use this tool when the user asks for deeper details on a specific artwork and you already have its `objectId`.

- **Inputs:**
  - `objectId` (integer): ID of the object to retrieve
  - `returnImage` (boolean, optional, default: `true`): Whether to include the object's image (if available) in the tool result
- **Output:**
  ```text
  Object ID: 436532
  Title: Self-Portrait with a Straw Hat (obverse: The Potato Peeler)
  Artist: Vincent van Gogh
  Artist Bio: Dutch, Zundert 1853–1890 Auvers-sur-Oise
  Department: European Paintings
  Date: 1887
  Credit Line: Bequest of Miss Adelaide Milton de Groot (1876-1967), 1967
  Medium: Oil on canvas
  Dimensions: 16 x 12 1/2 in. (40.6 x 31.8 cm)
  Primary Image URL: https://images.metmuseum.org/CRDImages/ep/original/DT1502_cropped2.jpg
  Tags: Men, Self-portraits
  ```
  When `returnImage` is `true` and an image is available, an image content block (base64-encoded image data and MIME type) is appended to the tool result.

### 4. Open Met Explorer App (`open-met-explorer`)

Launches an interactive MCP App (`ui://met/explorer.html`) to search, filter, and inspect objects inside MCP clients that support Apps.

**Recommended flow:**

- Call `open-met-explorer` to launch and browse live search results (pass `q` to start searching immediately).
- Use `get-museum-object` only for items from the results that the user wants to explore in depth.

- **Inputs (all optional):**
  - `q` (string): Initial search term
  - `hasImages` (boolean, default: `true`): Prefer objects with images
  - `title` (boolean, default: `false`): Search titles only
  - `departmentId` (number): Pre-select a department filter
- **Output:**
  ```text
  Opening Met Explorer UI.
  ```

## Transports

This server supports two transports:

- **Stdio transport (default):** Used by MCP desktop clients (such as Claude Desktop).
- **Streamable HTTP transport:** Run with `--http` to expose an MCP endpoint at `/mcp`.

### Streamable HTTP Transport

Run with `npx` (recommended for end users):

```bash
npx -y metmuseum-mcp --http
```

Or run from a local clone:

```bash
pnpm run build
node dist/index.js --http
```

The server listens on:

```text
http://127.0.0.1:3001/mcp
```

Send request bodies as `application/json`. Express accepts gzip, deflate, and Brotli request compression and enforces a 100 KiB limit on the decompressed body.

Example with custom HTTP settings:

```bash
HOST=127.0.0.1 PORT=8080 ALLOWED_HOSTS=localhost,127.0.0.1 npx -y metmuseum-mcp --http
```

## Configuration

### General

The following environment variables apply to **all transports**:

| Variable | Default | Description |
| --- | --- | --- |
| `MET_API_TIMEOUT_MS` | `10000` | Timeout in milliseconds for outbound requests to the Met Collection API. |
| `MET_DEPARTMENTS_CACHE_TTL_MS` | `86400000` | Cache TTL in milliseconds for the departments list (default: 24 hours). |
| `MET_API_DEBUG` | `false` | Enables debug logging to `stderr` for schema validation failures (accepted truthy values: `1`, `true`, `yes`, `on`). |

### Streamable HTTP

The following environment variables apply when running with `--http`:

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `3001` | HTTP port used by the Streamable HTTP server. |
| `HOST` | `127.0.0.1` | Network interface the HTTP server binds to. |
| `ALLOWED_HOSTS` | `localhost,127.0.0.1` | Comma-separated hostnames allowed in the `Host` header. |
| `ALLOWED_ORIGINS` | Same as `ALLOWED_HOSTS` | Comma-separated hostnames allowed in the `Origin` header when present. For example, set `ALLOWED_ORIGINS=museum.example` if a reverse proxy forwards `Host: localhost:3001` and the browser sends `Origin: https://museum.example`. |

## Development

This project uses `pnpm` for local development and CI:

```bash
corepack enable
pnpm install
pnpm run build
pnpm run check
```

For non-interactive shells and CI runners, use `CI=true pnpm install --frozen-lockfile`.

After building, run `node scripts/smoke-http.mjs` to verify Streamable HTTP locally.

## Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

## License

This MCP server is licensed under the MIT License. This means you are free to use, modify, and distribute the software, subject to the terms and conditions of the MIT License. For more details, please see the `LICENSE` file in the project repository.

## Disclaimer

This library is not officially associated with The Metropolitan Museum of Art in New York. It is a third-party implementation of the [Metropolitan Museum of Art Collection API](https://metmuseum.github.io/) as an MCP server.
