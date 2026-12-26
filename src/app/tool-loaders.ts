import type { ComponentType } from 'react';

/** Each tool's page, fetched only when it is opened, so none of them weigh on the first page. */
export const LOADERS: Readonly<Record<string, () => Promise<ComponentType>>> = {
  merge: () => import('./pdf/merge-page.tsx').then((m) => m.MergePage),
  organize: () => import('./pdf/organize-page.tsx').then((m) => m.OrganizePage),
  split: () => import('./pdf/organize-page.tsx').then((m) => m.SplitPage),
  rotate: () => import('./pdf/organize-page.tsx').then((m) => m.RotatePage),
  'remove-pages': () => import('./pdf/page-ranges-page.tsx').then((m) => m.RemovePagesPage),
  'extract-pages': () => import('./pdf/page-ranges-page.tsx').then((m) => m.ExtractPagesPage),
  compress: () => import('./pdf/compress-page.tsx').then((m) => m.CompressPage),
  grayscale: () => import('./pdf/grayscale-page.tsx').then((m) => m.GrayscalePage),
  presets: () => import('./presets/picker-page.tsx').then((m) => m.PickerPage),
  passport: () => import('./presets/passport-page.tsx').then((m) => m.PassportPage),
  'pdf-to-images': () => import('./pdf/to-images-page.tsx').then((m) => m.ToImagesPage),
  'images-to-pdf': () => import('./pdf/merge-page.tsx').then((m) => m.ImagesToPdfPage),
  'pdf-to-text': () => import('./pdf/text-page.tsx').then((m) => m.TextPage),
  sign: () => import('./sign/sign-page.tsx').then((m) => m.SignPage),
  signature: () => import('./sign/signature-page.tsx').then((m) => m.SignatureMakerPage),
  'page-numbers': () => import('./pdf/numbers-page.tsx').then((m) => m.NumbersPage),
  watermark: () => import('./pdf/watermark-page.tsx').then((m) => m.WatermarkPage),
  'crop-pdf': () => import('./pdf/crop-page.tsx').then((m) => m.CropPdfPage),
  protect: () => import('./pdf/protect-page.tsx').then((m) => m.ProtectPage),
  unlock: () => import('./pdf/unlock-page.tsx').then((m) => m.UnlockPage),
  metadata: () => import('./pdf/metadata-page.tsx').then((m) => m.MetadataPage),
};
