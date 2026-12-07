import process from 'node:process';
import { hostHeaderValidation, originValidation } from '@modelcontextprotocol/express';
import { toNodeHandler } from '@modelcontextprotocol/node';
import {
  createMcpHandler,
  type McpServerFactory,
  ProtocolErrorCode,
} from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import express from 'express';

const MAX_REQUEST_BODY_SIZE = 100 * 1024;

function isSerializedOrigin(origin: string): boolean {
  try {
    const url = new URL(origin);
    return Boolean(url.host) && !origin.includes('%') && origin === `${url.protocol}//${url.host}`;
  } catch {
    return false;
  }
}

export async function startServer(
  createServer: McpServerFactory,
  isHttp: boolean = false,
): Promise<void> {
  if (isHttp) {
    await startStreamableHttpServer(createServer);
  } else {
    startStdioServer(createServer);
  }
}

function startStdioServer(createServer: McpServerFactory): void {
  const server = serveStdio(createServer, {
    legacy: 'serve',
    onerror: error => console.error('[MCP Stdio Error]', error),
  });
  console.error('Met Museum MCP server running on stdio');

  const shutdown = () => {
    server
      .close()
      .catch(error => console.error('[MCP Shutdown Error]', error))
      .finally(() => process.exit(0));
  };

  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

async function startStreamableHttpServer(createServer: McpServerFactory): Promise<void> {
  const port = Number.parseInt(process.env.PORT ?? '3001', 10);
  const hostname = process.env.HOST ?? '127.0.0.1';
  const configuredHosts = (process.env.ALLOWED_HOSTS ?? '')
    .split(',')
    .map(value => value.trim())
    .filter(Boolean);
  const allowedHosts = configuredHosts.length ? configuredHosts : ['localhost', '127.0.0.1'];
  const configuredOrigins = process.env.ALLOWED_ORIGINS?.split(',')
    .map(value => value.trim())
    .filter(Boolean);
  const allowedOrigins = configuredOrigins?.length ? configuredOrigins : allowedHosts;

  const handler = createMcpHandler(createServer, {
    legacy: 'stateless',
    maxRequestBodySize: MAX_REQUEST_BODY_SIZE,
    onerror: error => console.error('[MCP HTTP Error]', error),
  });

  const handleRequest = toNodeHandler(handler, { maxRequestBodySize: MAX_REQUEST_BODY_SIZE });
  // Let the SDK validate any syntactically valid JSON, including scalar values.
  const parseJson = express.json({ limit: MAX_REQUEST_BODY_SIZE, strict: false });
  const app = express();
  app.use(hostHeaderValidation(allowedHosts));
  app.all(
    '/mcp',
    (request, response, next) => {
      const origin = request.headers.origin;
      if (origin !== undefined && !isSerializedOrigin(origin)) {
        response.status(403).json({
          jsonrpc: '2.0',
          error: { code: -32000, message: 'Invalid Origin header' },
          id: null,
        });
        return;
      }
      next();
    },
    originValidation(allowedOrigins),
    (request, response, next) => {
      // Reject methods such as TRACE before the adapter constructs a Fetch Request.
      if (!['POST', 'GET', 'DELETE'].includes(request.method)) {
        response
          .set('Allow', 'POST')
          .status(405)
          .json({
            jsonrpc: '2.0',
            error: { code: -32000, message: 'Method not allowed.' },
            id: null,
          });
        return;
      }
      next();
    },
    (request, response, next) => {
      parseJson(request, response, (error?: unknown) => {
        if (!error || typeof error !== 'object' || !('status' in error) || error.status !== 400) {
          next(error);
          return;
        }
        response.status(400).json({
          jsonrpc: '2.0',
          error: { code: ProtocolErrorCode.ParseError, message: 'Parse error: Invalid JSON' },
          id: null,
        });
      });
    },
    (request, response) => {
      // The Node adapter builds the URL from Host and expects a path here.
      request.url = request.url.replace(/^https?:\/\/[^/?#]*/i, '');
      return handleRequest(request, response, request.body);
    },
  );

  const httpServer = app.listen(port, hostname);
  await new Promise<void>((resolve, reject) => {
    httpServer.once('listening', resolve);
    httpServer.once('error', reject);
  });
  console.error(`Met Museum MCP server running on http://${hostname}:${port}/mcp`);

  const shutdown = () => {
    console.error('\nShutting down...');
    handler
      .close()
      .catch(error => console.error('[MCP Shutdown Error]', error))
      .finally(() => httpServer.close(() => process.exit(0)));
  };

  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}
