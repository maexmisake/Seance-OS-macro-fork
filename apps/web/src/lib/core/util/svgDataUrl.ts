import { blobToBase64 } from '@core/component/OfficeImageDrop/office-image-drop-core';

/**
 * The address to show an SVG file from. Such a file can hold a script. Opened
 * in a tab of its own, as the browser's menu offers, a `blob:` address would run
 * it with the rights of the app; a `data:` address has none.
 */
export const svgDataUrl = async (svg: Blob) =>
  `data:image/svg+xml;base64,${await blobToBase64(svg)}`;
