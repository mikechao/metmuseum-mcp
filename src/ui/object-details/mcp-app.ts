import { App } from '@modelcontextprotocol/ext-apps';
import { type ArtworkImage, buildArtworkContext } from '../shared/artwork-context.js';
import type { ObjectData, ToolInputParams, ToolResult } from '../shared/types.js';
import {
  applyContext,
  errorToMessage,
  extractText,
  getElementById,
  getImageContent,
  isNonNullObject,
  parseObjectResult,
  startHeightSync,
  stringOrFallback,
  toSafeImageUrl,
} from '../shared/utils.js';

interface AppState {
  object: ObjectData | null;
  image: ArtworkImage | null;
  isAddingToConversation: boolean;
  addedObject: ObjectData | null;
  errorMessage: string | null;
}

const state: AppState = {
  object: null,
  image: null,
  isAddingToConversation: false,
  addedObject: null,
  errorMessage: null,
};

const titleEl = getElementById('title', HTMLHeadingElement);
const highlightsEl = getElementById('highlights', HTMLUListElement);
const metaDetailsEl = getElementById('meta-details', HTMLDetailsElement);
const metaSummaryEl = getElementById('meta-summary', HTMLElement);
const metaEl = getElementById('meta', HTMLDListElement);
const imageWrapEl = getElementById('image-wrap', HTMLDivElement);
const imageAmbientEl = getElementById('image-ambient', HTMLDivElement);
const imageEl = getElementById('object-image', HTMLImageElement);
const imageFallbackEl = getElementById('image-fallback', HTMLDivElement);
const addContextButton = getElementById('add-to-conversation', HTMLButtonElement);
const objectLinkEl = getElementById('object-link', HTMLAnchorElement);
const statusEl = getElementById('status', HTMLDivElement);
const emptyEl = getElementById('empty', HTMLDivElement);
const APP_VERSION = '__MET_MUSEUM_APP_VERSION__';

// Hosts handle width differently; sync height only to avoid narrow-width lock-in.
const app = new App(
  { name: 'met-object-details-app', version: APP_VERSION },
  {},
  { autoResize: false },
);
let stopHeightSync: (() => void) | null = null;

app.onhostcontextchanged = contextUpdate => {
  applyContext(contextUpdate);
};

app.ontoolinput = (params: ToolInputParams) => {
  applyInputState(params.arguments);
};

app.ontoolresult = (result: ToolResult) => {
  applyToolResult(result);
};

app.onteardown = async () => {
  if (stopHeightSync) {
    stopHeightSync();
    stopHeightSync = null;
  }
  return {};
};

metaDetailsEl.addEventListener('toggle', updateMetaSummary);
addContextButton.addEventListener('click', () => void addToConversation());
imageEl.addEventListener('error', handleImageLoadError);
imageEl.addEventListener('load', () => {
  imageEl.hidden = false;
  imageFallbackEl.hidden = true;
});

async function init(): Promise<void> {
  try {
    await app.connect();
    applyContext(app.getHostContext());
    stopHeightSync = startHeightSync(s => app.sendSizeChanged(s), '.app');
    render();
    setStatus('Waiting for object details...', false);
  } catch (error) {
    setStatus(errorToMessage(error), true);
  }
}

function applyInputState(rawInput: unknown): void {
  if (!isNonNullObject(rawInput)) {
    return;
  }

  const objectId = rawInput.objectId;
  if (typeof objectId === 'number' && Number.isFinite(objectId)) {
    setStatus(`Loading object ${objectId}...`, false);
    titleEl.textContent = 'Loading object details...';
  }
}

function applyToolResult(result: ToolResult): void {
  if (result.isError) {
    state.errorMessage = extractText(result) || 'Failed to load object details.';
    state.object = null;
    state.image = null;
    render();
    setStatus(state.errorMessage, true);
    return;
  }

  const object = parseObjectResult(result);
  state.object = object;
  state.image = getImageContent(result);
  state.errorMessage = null;
  render();

  const objectId = getObjectIdLabel(object);
  if (objectId) {
    setStatus(`Loaded object ${objectId}.`, false);
    return;
  }
  setStatus('Loaded object details.', false);
}

function updateAddContextButton(): void {
  const isAdded = state.object !== null && state.object === state.addedObject;
  addContextButton.hidden = !state.object || !getImageUrl(state.object);
  addContextButton.disabled = state.isAddingToConversation || isAdded;
  addContextButton.textContent = state.isAddingToConversation
    ? 'Adding...'
    : isAdded
      ? 'Added'
      : 'Add to conversation';
}

async function addToConversation(): Promise<void> {
  const objectData = state.object;
  if (!objectData || addContextButton.hidden || addContextButton.disabled) {
    return;
  }

  state.isAddingToConversation = true;
  updateAddContextButton();
  try {
    let image = state.image;
    const objectId = Number(objectData.objectID);
    if (!image && Number.isSafeInteger(objectId) && objectId > 0) {
      // A rendered card can have an image URL even when the host omits the image block.
      const result = await app.callServerTool({
        name: 'get-museum-object',
        arguments: { objectId, returnImage: true },
      });
      image = getImageContent(result);
    }

    if (state.object !== objectData) {
      return;
    }
    const payload = buildArtworkContext(app, objectData, image, 'met-object-details-app');
    if (!payload.canSendImage) {
      setStatus('Could not add the artwork image to the conversation.', true);
      return;
    }

    await app.updateModelContext(payload.context);
    if (state.object === objectData) {
      state.addedObject = objectData;
      setStatus('Artwork image and details added to the conversation.', false);
    }
  } catch (error) {
    if (state.object === objectData) {
      setStatus(errorToMessage(error), true);
    }
  } finally {
    state.isAddingToConversation = false;
    updateAddContextButton();
  }
}

function render(): void {
  metaEl.replaceChildren();
  highlightsEl.replaceChildren();
  emptyEl.hidden = true;
  statusEl.classList.toggle('error', Boolean(state.errorMessage));
  metaDetailsEl.hidden = false;
  updateAddContextButton();

  if (state.errorMessage) {
    titleEl.textContent = 'Unable to load object details';
    hideImagePresentation();
    highlightsEl.hidden = true;
    metaDetailsEl.hidden = true;
    objectLinkEl.hidden = true;
    emptyEl.textContent = state.errorMessage;
    emptyEl.hidden = false;
    updateMetaSummary();
    return;
  }

  if (!state.object) {
    titleEl.textContent = 'Waiting for object details...';
    hideImagePresentation();
    highlightsEl.hidden = true;
    metaDetailsEl.hidden = true;
    objectLinkEl.hidden = true;
    emptyEl.textContent = 'No object data is available for this result.';
    emptyEl.hidden = false;
    updateMetaSummary();
    return;
  }

  const objectData = state.object;
  const title = stringOrFallback(objectData.title, 'Untitled');
  titleEl.textContent = title;
  imageEl.alt = stringOrFallback(objectData.title, 'Artwork image');

  const imageUrl = getImageUrl(objectData);
  if (imageUrl) {
    showImage(imageUrl);
    metaDetailsEl.open = false;
  } else {
    showImageFallback('No image available for this object.');
    metaDetailsEl.open = true;
  }

  appendHighlight('Artist', objectData.artistDisplayName);
  appendHighlight('Date', objectData.objectDate);
  appendHighlight('Department', objectData.department);
  appendHighlight('Medium', objectData.medium);
  highlightsEl.hidden = highlightsEl.childElementCount === 0;

  appendMetaRow('Object ID', getObjectIdLabel(objectData));
  appendMetaRow('Artist', objectData.artistDisplayName);
  appendMetaRow('Artist Bio', objectData.artistDisplayBio);
  appendMetaRow('Department', objectData.department);
  appendMetaRow('Date', objectData.objectDate);
  appendMetaRow('Medium', objectData.medium);
  appendMetaRow('Dimensions', objectData.dimensions);
  appendMetaRow('Credit Line', objectData.creditLine);
  appendMetaRow('Tags', getTagsLabel(objectData.tags));
  metaDetailsEl.hidden = metaEl.childElementCount === 0;
  if (!metaDetailsEl.hidden) {
    updateMetaSummary();
  }

  const objectLink = getObjectLinkUrl(objectData);
  if (objectLink) {
    objectLinkEl.href = objectLink;
    objectLinkEl.hidden = false;
  } else {
    objectLinkEl.hidden = true;
  }
}

function appendMetaRow(label: string, value: string | number | null | undefined): void {
  if (value === undefined || value === null || value === '') {
    return;
  }

  const row = document.createElement('div');
  row.className = 'meta-row';

  const key = document.createElement('dt');
  key.className = 'meta-key';
  key.textContent = label;

  const content = document.createElement('dd');
  content.className = 'meta-value';
  content.textContent = String(value);

  row.append(key, content);
  metaEl.append(row);
}

function appendHighlight(label: string, value: string | undefined): void {
  if (!value) {
    return;
  }

  const item = document.createElement('li');
  item.textContent = `${label}: ${value}`;
  highlightsEl.append(item);
}

function getObjectIdLabel(objectData: ObjectData | null): string | undefined {
  if (!objectData) {
    return undefined;
  }

  const { objectID } = objectData;
  if (typeof objectID === 'number' && Number.isFinite(objectID)) {
    return String(objectID);
  }

  if (typeof objectID === 'string') {
    const trimmed = objectID.trim();
    return trimmed || undefined;
  }

  return undefined;
}

function getTagsLabel(tags: Array<{ term?: string }> | undefined): string | undefined {
  if (!Array.isArray(tags)) {
    return undefined;
  }

  const values = tags.map(tag => tag?.term?.trim()).filter((term): term is string => Boolean(term));
  if (!values.length) {
    return undefined;
  }
  return values.join(', ');
}

function getImageUrl(objectData: ObjectData): string | null {
  const candidateImageUrls = [
    state.image ? `data:${state.image.mimeType};base64,${state.image.data}` : null,
    objectData.primaryImage,
    objectData.primaryImageSmall,
  ];

  for (const candidateImageUrl of candidateImageUrls) {
    if (typeof candidateImageUrl !== 'string') {
      continue;
    }

    const safeImageUrl = toSafeImageUrl(candidateImageUrl);
    if (safeImageUrl) {
      return safeImageUrl;
    }
  }

  return null;
}

function getObjectLinkUrl(objectData: ObjectData): string | null {
  if (typeof objectData.objectURL === 'string') {
    const safeObjectLinkUrl = toSafeObjectLinkUrl(objectData.objectURL);
    if (safeObjectLinkUrl) {
      return safeObjectLinkUrl;
    }
  }

  const objectId = getObjectIdLabel(objectData);
  if (!objectId) {
    return null;
  }

  return `https://www.metmuseum.org/art/collection/search/${objectId}`;
}

function toSafeObjectLinkUrl(rawObjectUrl: string): string | null {
  const value = rawObjectUrl.trim();
  if (!value || !/^https:\/\//i.test(value)) {
    return null;
  }

  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' ? parsed.href : null;
  } catch {
    return null;
  }
}

function toSafeCssUrl(rawValue: string): string {
  const escaped = rawValue.replace(/["\\\n\r\f]/g, '\\$&');
  return `url("${escaped}")`;
}

function hideImagePresentation(): void {
  imageEl.hidden = true;
  imageEl.removeAttribute('src');
  imageFallbackEl.hidden = true;
  imageWrapEl.hidden = true;
  imageAmbientEl.style.backgroundImage = '';
}

function showImage(imageUrl: string): void {
  const safeImageUrl = toSafeImageUrl(imageUrl);
  if (!safeImageUrl) {
    showImageFallback('Image unavailable for this object.');
    return;
  }

  imageFallbackEl.hidden = true;
  imageEl.hidden = false;
  imageEl.src = safeImageUrl;
  imageWrapEl.hidden = false;
  imageAmbientEl.style.backgroundImage = toSafeCssUrl(safeImageUrl);
}

function showImageFallback(message: string): void {
  imageEl.hidden = true;
  imageEl.removeAttribute('src');
  imageFallbackEl.textContent = message;
  imageFallbackEl.hidden = false;
  imageWrapEl.hidden = false;
  imageAmbientEl.style.backgroundImage = '';
}

function handleImageLoadError(): void {
  showImageFallback('Image unavailable for this object.');
  const objectId = getObjectIdLabel(state.object);
  if (objectId) {
    setStatus(`Loaded object ${objectId}, but image is unavailable.`, false);
    return;
  }

  setStatus('Object details loaded, but image is unavailable.', false);
}

function setStatus(message: string, isError: boolean): void {
  statusEl.textContent = message;
  statusEl.classList.toggle('error', isError);
}

function updateMetaSummary(): void {
  metaSummaryEl.textContent = metaDetailsEl.open
    ? 'Hide full object details'
    : 'Show full object details';
}

init().catch((error: unknown) => {
  setStatus(errorToMessage(error), true);
});
