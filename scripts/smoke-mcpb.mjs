// Run after building, with the path to a cleanly extracted MCPB archive from that build.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import process from 'node:process';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

assert.ok(process.argv[2], 'Provide the directory containing the extracted MCPB.');
const bundle = resolve(process.argv[2]);
const manifest = JSON.parse(readFileSync(join(bundle, 'manifest.json'), 'utf8'));
const { command, args } = manifest.server.mcp_config;
const client = new Client({ name: 'met-mcpb-smoke', version: '1.0.0' });
const transport = new StdioClientTransport({
  command,
  args: args.map(arg => arg.replace(/\$\{__dirname\}/g, () => bundle)),
  cwd: bundle,
});

try {
  await client.connect(transport);
  const { tools } = await client.listTools();
  assert.deepEqual(
    tools.map(tool => tool.name).sort(),
    manifest.tools.map(tool => tool.name).sort(),
  );

  const appTools = [
    ['get-museum-object', 'ui://met/object-details.html', 'object-details'],
    ['open-met-explorer', 'ui://met/explorer.html', 'met-explorer'],
  ];
  for (const [name, uri, directory] of appTools) {
    const tool = tools.find(tool => tool.name === name);
    assert.equal(tool?._meta?.ui?.resourceUri, uri, `${name} must link to its App resource`);

    const { contents } = await client.readResource({ uri });
    const app = contents.find(content => content.uri === uri);
    assert.equal(app?.mimeType, 'text/html;profile=mcp-app', `${uri} must be an MCP App`);
    const expected = readFileSync(
      new URL(`../dist/ui/${directory}/mcp-app.html`, import.meta.url),
      'utf8',
    ).replaceAll('__MET_MUSEUM_APP_VERSION__', manifest.version);
    assert.ok(app?.text === expected, `${uri} must match the built App HTML`);
    const inlineScript = /<script>(.*?)<\/script>/is.exec(app.text)?.[1];
    assert.ok(inlineScript?.trim(), `${uri} must contain an inline App bundle`);
  }
  console.log('The extracted MCPB started, listed its tools, and served both App resources.');
} finally {
  await client.close();
}
