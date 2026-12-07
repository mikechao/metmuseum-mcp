import type { CallToolResult, ImageContent, TextContent } from '@modelcontextprotocol/server';
import z from 'zod';
import type { MetMuseumApiClient } from '../api/MetMuseumApiClient.js';
import { MetMuseumApiError } from '../api/MetMuseumApiClient.js';
import type { GetMuseumObjectStructuredContentSchema } from '../types/types.js';

type GetMuseumObjectStructuredContent = z.infer<typeof GetMuseumObjectStructuredContentSchema>;

export class GetObjectTool {
  public readonly name: string = 'get-museum-object';
  public readonly description: string =
    'Get a museum object by its ID, from the Metropolitan Museum of Art Collection. ' +
    'Use this when the user asks for deeper details on a specific object ID. ' +
    'If the user wants to discuss the image and it is unavailable in chat, ask them to select Add to conversation on the artwork card.';

  public readonly inputSchema = z
    .object({
      objectId: z
        .number()
        .int()
        .positive()
        .describe('The positive integer ID of the museum object to retrieve'),
      returnImage: z
        .boolean()
        .optional()
        .default(true)
        .describe('Whether to return the image (if available) of the object'),
    })
    .describe('Get a museum object by its ID');

  private readonly apiClient: MetMuseumApiClient;

  constructor(apiClient: MetMuseumApiClient) {
    this.apiClient = apiClient;
  }

  public async execute({
    objectId,
    returnImage,
  }: z.infer<typeof this.inputSchema>): Promise<CallToolResult> {
    try {
      const data = await this.apiClient.getObject(objectId);
      const tagsText = Array.isArray(data.tags)
        ? data.tags
            .map(tag => tag?.term?.trim())
            .filter((term): term is string => Boolean(term))
            .join(', ')
        : '';

      let text =
        `Object ID: ${data.objectID}\n` +
        `Title: ${data.title}\n` +
        `${data.artistDisplayName ? `Artist: ${data.artistDisplayName}\n` : ''}` +
        `${data.artistDisplayBio ? `Artist Bio: ${data.artistDisplayBio}\n` : ''}` +
        `${data.department ? `Department: ${data.department}\n` : ''}` +
        `${data.objectDate ? `Date: ${data.objectDate}\n` : ''}` +
        `${data.creditLine ? `Credit Line: ${data.creditLine}\n` : ''}` +
        `${data.medium ? `Medium: ${data.medium}\n` : ''}` +
        `${data.dimensions ? `Dimensions: ${data.dimensions}\n` : ''}` +
        `${data.primaryImage ? `Primary Image URL: ${data.primaryImage}\n` : ''}` +
        `${tagsText ? `Tags: ${tagsText}\n` : ''}`;

      let imageContent: ImageContent | null = null;
      let imageFetchFailed = false;
      const preferredImageUrl = data.primaryImageSmall || data.primaryImage;

      if (returnImage && preferredImageUrl) {
        try {
          const image = await this.apiClient.getImageAsBase64(preferredImageUrl);
          imageContent = {
            type: 'image',
            data: image.data,
            mimeType: image.mimeType,
          };
        } catch {
          // Note: Image fetch failed - we'll add a note to the text below.
          // This can happen due to network issues, timeouts, or invalid URLs.
          imageFetchFailed = true;
        }
      }

      if (imageFetchFailed) {
        const fallbackImageUrl = data.primaryImage || data.primaryImageSmall;
        text += fallbackImageUrl
          ? `\nNote: Image could not be loaded. You can try accessing it directly here: ${fallbackImageUrl}`
          : '\nNote: Image could not be loaded.';
      }

      const content: Array<TextContent | ImageContent> = [];
      content.push({
        type: 'text',
        text,
      });
      if (imageContent) {
        content.push(imageContent);
      }

      const structuredContent: GetMuseumObjectStructuredContent = {
        object: data,
      };

      return {
        content,
        structuredContent,
      };
    } catch (error) {
      if (error instanceof MetMuseumApiError) {
        const message = error.isUserFriendly
          ? error.message
          : `Error getting museum object id ${objectId}: ${error.message}`;
        return {
          content: [{ type: 'text', text: message }],
          isError: true,
        };
      }
      // Note: Error is already returned to user in the tool response.
      // No need to log to stderr as it would leak implementation details in stdio mode.
      return {
        content: [{ type: 'text', text: `Error getting museum object id ${objectId}: ${error}` }],
        isError: true,
      };
    }
  }
}
