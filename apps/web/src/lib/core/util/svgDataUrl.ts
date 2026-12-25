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

/** `src` for an `<img>`, or {@link svgDataUrl} in place of an SVG in memory. */
export function createSafeImageSrc(src: Accessor<string>): Accessor<string> {
  const [svgUrl, setSvgUrl] = createSignal('');

  createEffect(
    on(src, (url) => {
      setSvgUrl('');
      if (!url.startsWith('blob:')) return;

      let current = true;
      onCleanup(() => (current = false));
      fireAndForget(
        (async () => {
          const file = await platformFetch(url);
          if (!file.headers.get('content-type')?.startsWith('image/svg'))
            return;
          const safe = await svgDataUrl(await file.blob());
          if (current) setSvgUrl(safe);
        })(),
        'safe-image-src'
      );
    })
  );

  return () => svgUrl() || src();
}
