import { blobToBase64 } from '@core/component/OfficeImageDrop/office-image-drop-core';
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
 * `src` for an `<img>`, or {@link svgDataUrl} in place of an SVG in memory.
 * Until it is known whether it is one, the result is `''`.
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
        const isSvg = file.headers.get('content-type')?.startsWith('image/svg');
        return isSvg ? svgDataUrl(await file.blob()) : url;
      };
      fireAndForget(
        safe()
          // It is gone from memory. The <img> then reports it as broken.
          .catch(() => url)
          .then((shown) => current && setSafeUrl(shown)),
        'safe-image-src'
      );
    })
  );

  return () => (inMemory(src()) ? safeUrl() : src());
}
