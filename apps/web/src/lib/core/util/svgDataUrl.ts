import {
  blobToBase64,
  detectRasterFormat,
  readBlobBytes,
} from '@core/component/OfficeImageDrop/office-image-drop-core';
import { fireAndForget } from '@core/util/fireAndForget';
import { platformFetch } from '@core/util/platformFetch';
import {
  type Accessor,
  createEffect,
  createSignal,
  on,
  onCleanup,
} from 'solid-js';

/**
 * The address to show an SVG file from. Such a file can hold a script. Opened
 * in a tab of its own, as the browser's menu offers, a `blob:` address would run
 * it with the rights of the app; a `data:` address has none.
 */
export const svgDataUrl = async (svg: Blob) =>
  `data:image/svg+xml;base64,${await blobToBase64(svg)}`;

/**
 * `src` for an `<img>`, or a `data:` address in place of a file in memory that
 * may be an SVG. Until it is known whether it is one, the result is `''`.
 */
export function createSafeImageSrc(src: Accessor<string>): Accessor<string> {
  const inMemory = (url: string) => url.startsWith('blob:');
  const [safeUrl, setSafeUrl] = createSignal('');

  createEffect(
    on(src, (url) => {
      setSafeUrl('');
      if (!inMemory(url)) return;

      let current = true;
      onCleanup(() => (current = false));
      const safe = async () => {
        const file = await platformFetch(url);
        const type = file.headers.get('content-type') ?? '';
        if (/^image\/(?!svg)/.test(type)) return url;
        // A picture dragged in from a website has the type that site gave it.
        const blob = await file.blob();
        const bitmap = detectRasterFormat(await readBlobBytes(blob));
        return bitmap
          ? `data:image/${bitmap};base64,${await blobToBase64(blob)}`
          : svgDataUrl(blob);
      };
      fireAndForget(
        safe()
          // It cannot be read. The <img> reports this empty one as broken.
          .catch(() => 'data:,')
          .then((shown) => current && setSafeUrl(shown)),
        'safe-image-src'
      );
    })
  );

  return () => (inMemory(src()) ? safeUrl() : src());
}
