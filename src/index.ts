#!/usr/bin/env node

import process from 'node:process';
import { createMetMuseumServer } from './MetMuseumServer.js';
import { startServer } from './server-utils.js';

const http = process.argv.includes('--http');

startServer(createMetMuseumServer, http).catch(error => {
  console.error('Failed to start MCP server:', error);
  process.exit(1);
});
