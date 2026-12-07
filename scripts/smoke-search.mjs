// Run after pnpm run build to verify search pagination against controlled Met responses.
import assert from 'node:assert/strict';
import { MetMuseumApiClient } from '../dist/api/MetMuseumApiClient.js';
import { SearchMuseumObjectsTool } from '../dist/tools/SearchMuseumObjectsTool.js';
import { createInitialState, updatePagination } from '../dist/ui/met-explorer/state.js';

function objectIDs(offset, length) {
  return Array.from({ length }, (_, index) => offset + index + 1);
}

const requests = [];
const fetch = globalThis.fetch;
globalThis.fetch = async url => {
  const { pathname, searchParams } = new URL(url);
  assert.equal(pathname, '/public/collection/v1.1/search');
  const q = searchParams.get('q');
  const offset = Number(searchParams.get('offset'));
  const limit = Number(searchParams.get('limit'));
  requests.push({ q, offset, limit });
  switch (q) {
    case 'french':
      assert.equal(searchParams.get('hasImages'), 'true');
      return Response.json({ total: 35_278, objectIDs: objectIDs(offset, limit) });
    case 'short larger range':
      return Response.json({ total: 600, objectIDs: objectIDs(offset, limit > 12 ? 3 : limit) });
    case 'shrinking result set':
      if (offset === 1590) {
        return Response.json({ total: 550, objectIDs: null });
      }
      return Response.json({ total: 18, objectIDs: offset === 10 ? objectIDs(10, 8) : null });
    case 'inconsistent result set':
      return Response.json({ total: 42, objectIDs: null });
    case 'empty result set':
      return Response.json({ total: 0, objectIDs: null });
    default:
      throw new Error(`Unexpected search query ${q}`);
  }
};

async function search(args) {
  // The HTTP handler creates a new client for each request.
  const tool = new SearchMuseumObjectsTool(new MetMuseumApiClient());
  return await tool.execute(args);
}

async function page(args) {
  const result = await search(args);
  assert.equal(result.isError, false, JSON.stringify(result.content));
  return result.structuredContent;
}

try {
  const frenchSearch = { q: 'french', pageSize: 12, hasImages: true };
  const first = await page({ ...frenchSearch, page: 823 });
  const second = await page({ ...frenchSearch, page: 824 });
  assert.deepEqual(first.objectIDs, objectIDs(9864, 12));
  assert.deepEqual(second.objectIDs, objectIDs(9876, 12));
  assert.deepEqual(await page({ ...frenchSearch, page: 823 }), first);

  const last = await page({ ...frenchSearch, page: 900 });
  assert.deepEqual(last, {
    total: 35_278,
    page: 834,
    pageSize: 12,
    totalPages: 834,
    objectIDs: objectIDs(9996, 4),
  });
  assert.deepEqual(requests.splice(0), [
    { q: 'french', offset: 9864, limit: 12 },
    { q: 'french', offset: 9876, limit: 12 },
    { q: 'french', offset: 9864, limit: 12 },
    { q: 'french', offset: 9996, limit: 4 },
  ]);

  const shortRange = await page({ q: 'short larger range', pageSize: 12 });
  assert.deepEqual(shortRange.objectIDs, objectIDs(0, 12));
  assert.deepEqual(requests.splice(0), [{ q: 'short larger range', offset: 0, limit: 12 }]);

  const q = 'shrinking result set';
  assert.deepEqual(await page({ q, page: 160, pageSize: 10 }), {
    total: 18,
    page: 2,
    pageSize: 10,
    totalPages: 2,
    objectIDs: objectIDs(10, 8),
  });
  assert.deepEqual(requests.splice(0), [
    { q, offset: 1590, limit: 10 },
    { q, offset: 540, limit: 10 },
    { q, offset: 10, limit: 10 },
  ]);

  const inconsistent = await search({ q: 'inconsistent result set' });
  assert.equal(inconsistent.isError, true);
  assert.match(inconsistent.content[0].text, /consistent page.*Please try again/);
  assert.equal(requests.splice(0).length, 3);

  assert.deepEqual(await page({ q: 'empty result set', page: 5 }), {
    total: 0,
    page: 1,
    pageSize: 24,
    totalPages: 0,
    objectIDs: [],
  });
} finally {
  globalThis.fetch = fetch;
}

const state = createInitialState();
const pagination = {
  resultsPaginationEl: { style: {} },
  pageInfoEl: {},
  prevPageButton: {},
  nextPageButton: {},
};
state.totalResults = 35_278;
state.currentPage = 834;
state.totalPages = 834;
updatePagination(state, pagination);
assert.equal(pagination.nextPageButton.disabled, true);
assert.match(pagination.pageInfoEl.textContent, /Browsing the first 10,000 matches/);

state.totalResults = 10_000;
updatePagination(state, pagination);
assert.equal(pagination.pageInfoEl.textContent, 'Page 834 of 834');

console.log('Search pagination smoke checks passed.');
