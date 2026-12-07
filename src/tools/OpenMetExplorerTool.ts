import type { CallToolResult } from '@modelcontextprotocol/server';
import z from 'zod';
import type { OpenMetExplorerStructuredContentSchema } from '../types/types.js';

type OpenMetExplorerStructuredContent = z.infer<typeof OpenMetExplorerStructuredContentSchema>;

export class OpenMetExplorerTool {
  public readonly name: string = 'open-met-explorer';
  public readonly description: string =
    'Open the interactive Met Explorer app for browsing and filtering objects. ' +
    'For exploration intents, pass q so the app can run a live search on open. ' +
    'After opening, keep your chat handoff short and UI-focused. ' +
    'Use artwork explicitly shared through Add to conversation to resolve ambiguous follow-ups about what the user is looking at. ' +
    'For deeper details on a specific object ID, prefer get-museum-object.';

  public readonly resourceUri: string = 'ui://met/explorer.html';

  public readonly inputSchema = z
    .object({
      q: z
        .string()
        .optional()
        .describe(
          'Optional initial search query to seed the explorer. If provided, the app automatically executes the search on launch',
        ),
      hasImages: z
        .boolean()
        .optional()
        .default(true)
        .describe('Whether the initial search should prioritize objects with images'),
      title: z
        .boolean()
        .optional()
        .default(false)
        .describe('Whether the initial query should search only object titles'),
      departmentId: z
        .number()
        .optional()
        .describe('Optional department id to pre-select in the explorer'),
    })
    .describe('Open the Met Museum explorer app UI');

  public async execute(args: z.infer<typeof this.inputSchema>): Promise<CallToolResult> {
    const structuredContent: OpenMetExplorerStructuredContent = {
      initialState: args,
    };

    return {
      content: [
        {
          type: 'text',
          text: `Opening Met Explorer UI.

Assistant response style after opening this app:
- Keep the first response brief (1 short paragraph, optionally 2-3 bullets).
- Focus on what the user can do in this UI right now; avoid long art-history background unless the user explicitly asks for it.
- Mention only existing controls/features: search query, department filter, "Has images", "Title only", pagination, selecting a result card, and "Add to conversation".
- Do not claim unsupported features (for example timeline mode, side-by-side compare, zoom controls, date filter, medium filter, or on-view filter) unless they are actually present in context.
- If q was provided, acknowledge that the explorer is already seeded with that query.

Explorer context handling:
- For ambiguous follow-ups about what the user is looking at, use the artwork they shared through "Add to conversation" if it is in context. If only a search results snapshot is available, summarize those results.
- Describe visual details from the artwork's image. If the user asks about visual details and you have the object ID but lack the image, call get-museum-object with {"objectId": <id>, "returnImage": true}.
- If the user refers to a selection you cannot identify, ask which artwork they mean.
- When the user asks about the existing search results, use the available results snapshot and cite titles and object IDs from it.`,
        },
      ],
      structuredContent,
      isError: false,
    };
  }
}
