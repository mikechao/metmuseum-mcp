import type { CallToolResult } from '@modelcontextprotocol/server';
import z from 'zod';
import type { MetMuseumApiClient } from '../api/MetMuseumApiClient.js';
import { MetMuseumApiError } from '../api/MetMuseumApiClient.js';
import {
  DEFAULT_SEARCH_TOOL_PAGE_SIZE,
  MAX_SEARCH_PAGE_SIZE,
  MET_SEARCH_RESULT_WINDOW,
} from '../constants.js';
import type { SearchMuseumObjectsStructuredContentSchema } from '../types/types.js';

type SearchMuseumObjectsStructuredContent = z.infer<
  typeof SearchMuseumObjectsStructuredContentSchema
>;

const SearchInputBaseSchema = z.object({
  q: z
    .string()
    .trim()
    .min(1, 'The search query (q) must not be empty.')
    .describe('Search term to match against object data'),
  hasImages: z
    .boolean()
    .optional()
    .default(false)
    .describe(`Only returns objects that have images`),
  title: z
    .boolean()
    .optional()
    .default(false)
    .describe(`This should be set to true if you want to search for objects by title`),
  isHighlight: z
    .boolean()
    .optional()
    .default(false)
    .describe(`Only returns objects designated as highlights`),
  tags: z
    .boolean()
    .optional()
    .default(false)
    .describe(`Only returns objects that have subject keyword tags`),
  isOnView: z
    .boolean()
    .optional()
    .default(false)
    .describe(`Only returns objects currently on view`),
  artistOrCulture: z
    .boolean()
    .optional()
    .default(false)
    .describe(`When true, q is matched against artist or culture`),
  departmentId: z
    .number()
    .optional()
    .describe(
      `Returns objects that are in the specified department. The departmentId should come from the 'list-departments' tool.`,
    ),
  medium: z.string().optional().describe(`Restricts search to objects with the specified medium`),
  geoLocation: z
    .string()
    .optional()
    .describe(`Restricts search to objects with the specified geographic location`),
  dateBegin: z
    .number()
    .int()
    .optional()
    .describe(`Start year for a date range filter. Must be provided together with dateEnd.`),
  dateEnd: z
    .number()
    .int()
    .optional()
    .describe(`End year for a date range filter. Must be provided together with dateBegin.`),
  page: z
    .number()
    .int()
    .positive()
    .optional()
    .default(1)
    .describe(`1-based page number for paginated object IDs`),
  pageSize: z
    .number()
    .int()
    .positive()
    .max(MAX_SEARCH_PAGE_SIZE)
    .optional()
    .default(DEFAULT_SEARCH_TOOL_PAGE_SIZE)
    .describe(`Number of object IDs to return per page (max ${MAX_SEARCH_PAGE_SIZE})`),
});

const MAX_SEARCH_PAGE_ATTEMPTS = 3;

export const SearchInputSchema = SearchInputBaseSchema.refine(
  ({ dateBegin, dateEnd }) => (dateBegin === undefined) === (dateEnd === undefined),
  {
    message: 'dateBegin and dateEnd must both be provided when filtering by date range.',
    path: ['dateBegin'],
  },
);

/**
 * Tool for searching objects in the Met Museum
 */
export class SearchMuseumObjectsTool {
  // Define public tool properties
  public readonly name: string = 'search-museum-objects';
  public readonly description: string =
    'Search for objects in the Metropolitan Museum of Art (Met Museum). Will return Total objects found, ' +
    'followed by a paginated list of Object Ids. ' +
    'If the Met Explorer app (open-met-explorer) is open and the user is referring to its existing results, prefer using those results from context instead of calling this tool. ' +
    'The parameter title should be set to true if you want to search for objects by title. ' +
    'The parameter hasImages is false by default, but can be set to true to return only objects with images. ' +
    'Additional optional filters are available for highlights, tags, on-view status, artist/culture match, medium, ' +
    'geographic location, and date range. ' +
    `Use page and pageSize to browse the first ${MET_SEARCH_RESULT_WINDOW} matches. ` +
    "The Met's result order can change between requests.";

  // Check the date pair in execute so callers receive the tool's validation message.
  public readonly inputSchema = SearchInputBaseSchema;

  private readonly apiClient: MetMuseumApiClient;

  constructor(apiClient: MetMuseumApiClient) {
    this.apiClient = apiClient;
  }

  /**
   * Execute the search operation
   */
  public async execute(input: z.infer<typeof this.inputSchema>): Promise<CallToolResult> {
    try {
      const parsedInput = SearchInputSchema.safeParse(input);
      if (!parsedInput.success) {
        const validationMessage = parsedInput.error.issues
          .map(issue => {
            const path = issue.path.length > 0 ? `${issue.path.join('.')}: ` : '';
            return `${path}${issue.message}`;
          })
          .join(' ');

        return {
          content: [
            {
              type: 'text',
              text: validationMessage || 'Invalid search input.',
            },
          ],
          isError: true,
        };
      }

      const { page, pageSize, ...filters } = parsedInput.data;
      const requestedPage = Math.min(page, Math.ceil(MET_SEARCH_RESULT_WINDOW / pageSize));
      let pageToFetch = requestedPage;

      for (let attempt = 0; attempt < MAX_SEARCH_PAGE_ATTEMPTS; attempt++) {
        const offset = (pageToFetch - 1) * pageSize;
        const { total, objectIDs: pageIDs } = await this.apiClient.searchObjects({
          ...filters,
          offset,
          limit: Math.min(pageSize, MET_SEARCH_RESULT_WINDOW - offset),
        });
        if (total === 0) {
          return {
            content: [{ type: 'text', text: 'No objects found' }],
            structuredContent: { total, page: 1, pageSize, totalPages: 0, objectIDs: [] },
            isError: false,
          };
        }

        const reachableTotal = Math.min(total, MET_SEARCH_RESULT_WINDOW);
        const totalPages = Math.ceil(reachableTotal / pageSize);
        const safePage = Math.min(requestedPage, totalPages);
        const expectedCount = Math.min(pageSize, reachableTotal - offset);
        if (safePage === pageToFetch && pageIDs && pageIDs.length >= expectedCount) {
          const objectIDs = pageIDs.slice(0, expectedCount);
          const text = `Total objects found: ${total}\nPage: ${safePage}/${totalPages}\nObject IDs: ${objectIDs.join(', ')}`;
          const structuredContent: SearchMuseumObjectsStructuredContent = {
            total,
            page: safePage,
            pageSize,
            totalPages,
            objectIDs,
          };
          return {
            content: [{ type: 'text', text }],
            structuredContent,
            isError: false,
          };
        }

        pageToFetch = safePage;
      }

      throw new MetMuseumApiError(
        'The Met Museum API could not load a consistent page of search results. Please try again.',
        undefined,
        true,
      );
    } catch (error) {
      // Note: Error is returned to user in the tool response below.
      // No need to log to stderr as it would leak implementation details in stdio mode.
      const message =
        error instanceof MetMuseumApiError && error.isUserFriendly
          ? error.message
          : `Error searching museum objects: ${error}`;
      return {
        content: [{ type: 'text', text: message }],
        isError: true,
      };
    }
  }
}
