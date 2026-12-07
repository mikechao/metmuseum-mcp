// Run after pnpm run build to verify the built Streamable HTTP endpoint.
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { request } from 'node:http';
import { createServer } from 'node:net';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { brotliCompressSync, deflateSync, gzipSync } from 'node:zlib';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';

const host = '127.0.0.1';
const originHost = 'museum.example';
const origin = `https://${originHost}`;
const toolList = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
const bodyLimit = 100 * 1024;

function send(
  port,
  path,
  { method = 'POST', body = method === 'POST' ? toolList : '', headers } = {},
) {
  return new Promise((resolve, reject) => {
    const req = request(
      {
        host,
        port,
        path,
        method,
        headers: {
          accept: 'application/json, text/event-stream',
          'content-type': 'application/json',
          'content-length': Buffer.byteLength(body),
          ...headers,
        },
        signal: AbortSignal.timeout(3000),
      },
      res => {
        let text = '';
        res.setEncoding('utf8').on('data', chunk => {
          text += chunk;
        });
        res.once('end', () => resolve({ status: res.statusCode, headers: res.headers, text }));
        res.once('error', reject);
      },
    );
    req.once('error', reject);
    req.end(body);
  });
}

async function checkHttpEndpoint(port) {
  for (const path of ['/MCP/?source=proxy', `http://${host}:${port}/mcp?source=proxy`]) {
    const proxied = await send(port, path, { headers: { origin } });
    assert.equal(proxied.status, 200, proxied.text);
    assert.match(proxied.text, /list-departments/);
  }

  const wrongHost = await send(port, '/mcp', { headers: { host: originHost, origin } });
  assert.equal(wrongHost.status, 403);
  for (const invalidOrigin of ['', `http://${host}:${port}`, `${origin}/`]) {
    assert.equal((await send(port, '/mcp', { headers: { origin: invalidOrigin } })).status, 403);
  }
  for (const path of ['/elsewhere', '/prefix/../mcp', '/prefix/%2e%2e/mcp']) {
    assert.equal((await send(port, path)).status, 404, path);
  }

  for (const headers of [{}, { 'mcp-protocol-version': '2026-07-28' }]) {
    for (const [body, code] of [
      ['{invalid', -32700],
      ['null', -32600],
    ]) {
      const rejected = await send(port, '/mcp', { body, headers });
      assert.equal(rejected.status, 400, body);
      assert.match(rejected.headers['content-type'], /^application\/json\b/i, body);
      const reply = JSON.parse(rejected.text);
      assert.equal(reply.jsonrpc, '2.0');
      assert.equal(reply.id, null);
      assert.equal(reply.error.code, code, body);
    }
  }
  for (const method of ['TRACE', 'GET', 'DELETE']) {
    const rejected = await send(port, '/mcp', { method });
    assert.equal(rejected.status, 405, method);
    assert.equal(rejected.headers.allow, 'POST', method);
  }
}

async function checkJsonUploads(port) {
  const encodings = [
    ['identity', Buffer.from],
    ['gzip', gzipSync],
    ['deflate', deflateSync],
    ['br', brotliCompressSync],
  ];
  for (const [encoding, encode] of encodings) {
    const headers = { 'content-encoding': encoding };
    const atLimit = await send(port, '/mcp', { body: encode(toolList.padEnd(bodyLimit)), headers });
    assert.equal(atLimit.status, 200, encoding);
    assert.match(atLimit.text, /list-departments/);
    const overLimit = await send(port, '/mcp', {
      body: encode(toolList.padEnd(bodyLimit + 1)),
      headers,
    });
    assert.equal(overLimit.status, 413, encoding);
  }
  assert.equal(
    (await send(port, '/mcp', { headers: { 'content-encoding': 'unsupported' } })).status,
    415,
  );

  const launch = JSON.stringify({
    jsonrpc: '2.0',
    id: 2,
    method: 'tools/call',
    params: { name: 'open-met-explorer', arguments: { q: 'café' } },
  });
  const littleEndian = Buffer.from(launch, 'utf16le');
  const bigEndian = Buffer.from(littleEndian).swap16();
  for (const [charset, body] of [
    ['utf-16', Buffer.concat([Buffer.from([0xfe, 0xff]), bigEndian])],
    ['utf-16le', littleEndian],
    ['utf-16be', bigEndian],
  ]) {
    const result = await send(port, '/mcp', {
      body,
      headers: { 'content-type': `application/json; charset=${charset}` },
    });
    assert.equal(result.status, 200, charset);
    assert.match(result.text, /café/);
  }
}

async function checkMcpClient(port, mode, missingResourceCode) {
  const client = new Client(
    { name: 'met-http-smoke', version: '1.0.0' },
    { versionNegotiation: { mode } },
  );
  const transport = new StreamableHTTPClientTransport(new URL(`http://${host}:${port}/mcp`));
  try {
    await client.connect(transport);
    const { tools } = await client.listTools();
    assert.ok(tools.some(tool => tool.name === 'list-departments'));
    const result = await client.callTool({
      name: 'open-met-explorer',
      arguments: { q: 'café' },
    });
    assert.equal(result.structuredContent?.initialState.q, 'café');
    await assert.rejects(client.readResource({ uri: 'ui://met/unknown.html' }), {
      code: missingResourceCode,
    });
  } finally {
    await client.close();
  }
}

const probe = createServer().listen(0, host);
await once(probe, 'listening');
const { port } = probe.address();
await new Promise(resolve => probe.close(resolve));

const entryPoint = fileURLToPath(new URL('../dist/index.js', import.meta.url));
const server = spawn(process.execPath, [entryPoint, '--http'], {
  env: {
    ...process.env,
    HOST: host,
    PORT: String(port),
    ALLOWED_HOSTS: host,
    ALLOWED_ORIGINS: originHost,
  },
  stdio: ['ignore', 'ignore', 'pipe'],
});
const closed = once(server, 'close');
try {
  const [output] = await once(server.stderr, 'data', { signal: AbortSignal.timeout(3000) });
  assert.match(String(output), /Met Museum MCP server running on/);
  await checkHttpEndpoint(port);
  await checkJsonUploads(port);
  await checkMcpClient(port, 'legacy', -32600);
  await checkMcpClient(port, { pin: '2026-07-28' }, -32602);
  console.log('Streamable HTTP smoke checks passed.');
} finally {
  server.kill();
  await closed;
}
