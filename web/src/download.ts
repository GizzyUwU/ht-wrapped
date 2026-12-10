import { toPng } from 'html-to-image';

/** Renders a DOM node to a PNG and triggers a download. */
export async function downloadNodeAsPng(node: HTMLElement, filename: string): Promise<void> {
  await document.fonts.ready;

  const dataUrl = await toPng(node, {
    pixelRatio: 3,
    cacheBust: true,
    backgroundColor: '#17171d',
  });

  const link = document.createElement('a');
  link.download = filename;
  link.href = dataUrl;
  link.click();
}
