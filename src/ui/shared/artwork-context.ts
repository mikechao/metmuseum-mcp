import type { App } from '@modelcontextprotocol/ext-apps';
import type { ObjectData, ToolContentBlock } from './types.js';
import { stringOrFallback } from './utils.js';

type ArtworkContextSource = 'met-explorer-app' | 'met-object-details-app';
export type ArtworkImage = Pick<Extract<ToolContentBlock, { type: 'image' }>, 'data' | 'mimeType'>;

export function buildObjectContextText(
  objectData: ObjectData,
  source: ArtworkContextSource,
): string {
  const location = source === 'met-explorer-app' ? 'Met Explorer' : 'the Met artwork card';
  const lines = [
    `The user shared this Met Museum artwork using "Add to conversation" in ${location}.`,
    `- Object ID: ${stringOrFallback(
      objectData.objectID === undefined ? undefined : String(objectData.objectID),
      'Unknown',
    )}`,
    `- Title: ${stringOrFallback(objectData.title, 'Untitled')}`,
    `- Artist: ${stringOrFallback(objectData.artistDisplayName, 'Unknown artist')}`,
    objectData.artistDisplayBio ? `- Artist Bio: ${objectData.artistDisplayBio}` : '',
    objectData.department ? `- Department: ${objectData.department}` : '',
    objectData.objectDate ? `- Date: ${objectData.objectDate}` : '',
    objectData.medium ? `- Medium: ${objectData.medium}` : '',
    objectData.dimensions ? `- Dimensions: ${objectData.dimensions}` : '',
    objectData.creditLine ? `- Credit Line: ${objectData.creditLine}` : '',
    objectData.primaryImage ? `- Primary Image URL: ${objectData.primaryImage}` : '',
  ].filter(Boolean);

  const tags = Array.isArray(objectData.tags)
    ? objectData.tags
        .map(tag => tag?.term)
        .filter((term): term is string => typeof term === 'string' && term.length > 0)
    : [];

  if (tags.length) {
    lines.push(`- Tags: ${tags.join(', ')}`);
  }

  return lines.join('\n');
}

export function buildArtworkContext(
  app: App,
  objectData: ObjectData,
  image: ArtworkImage | null,
  source: ArtworkContextSource,
) {
  const capabilities = app.getHostCapabilities()?.updateModelContext;
  const objectDetailsText = buildObjectContextText(objectData, source);
  const canSendImage = image !== null && (!capabilities || Boolean(capabilities.image));
  const content: ToolContentBlock[] = [{ type: 'text', text: objectDetailsText }];

  if (image && canSendImage) {
    content.push({ type: 'image', data: image.data, mimeType: image.mimeType });
  }

  return {
    objectDetailsText,
    canSendImage,
    context: {
      content,
      structuredContent: capabilities?.structuredContent
        ? { source, object: objectData, hasEmbeddedImage: canSendImage }
        : undefined,
    },
  };
}
