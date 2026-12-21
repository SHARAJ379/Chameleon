import { createBrowserRouter } from 'react-router';
import { CrashPage } from './crash-page.tsx';
import { HomePage } from './home-page.tsx';
import { Layout } from './layout.tsx';
import { NotFoundPage } from './not-found-page.tsx';
import { CropPdfPage } from './pdf/crop-page.tsx';
import { CompressPage } from './pdf/compress-page.tsx';
import { GrayscalePage } from './pdf/grayscale-page.tsx';
import { ImagesToPdfPage, MergePage } from './pdf/merge-page.tsx';
import { NumbersPage } from './pdf/numbers-page.tsx';
import { OrganizePage } from './pdf/organize-page.tsx';
import { ToImagesPage } from './pdf/to-images-page.tsx';
import { WatermarkPage } from './pdf/watermark-page.tsx';
import { SignPage } from './sign/sign-page.tsx';
import { SignatureMakerPage } from './sign/signature-page.tsx';
import { PassportPage } from './presets/passport-page.tsx';
import { PickerPage } from './presets/picker-page.tsx';
import { PresetPage } from './presets/preset-page.tsx';

export const router = createBrowserRouter([
  {
    Component: Layout,
    ErrorBoundary: CrashPage,
    children: [
      { index: true, Component: HomePage },
      { path: 'merge', Component: MergePage },
      { path: 'organize', Component: OrganizePage },
      { path: 'compress', Component: CompressPage },
      { path: 'pdf-to-images', Component: ToImagesPage },
      { path: 'images-to-pdf', Component: ImagesToPdfPage },
      { path: 'grayscale', Component: GrayscalePage },
      { path: 'sign', Component: SignPage },
      { path: 'signature', Component: SignatureMakerPage },
      { path: 'page-numbers', Component: NumbersPage },
      { path: 'watermark', Component: WatermarkPage },
      { path: 'crop-pdf', Component: CropPdfPage },
      { path: 'presets', Component: PickerPage },
      { path: 'presets/:id', Component: PresetPage },
      { path: 'passport', Component: PassportPage },
      { path: '*', Component: NotFoundPage },
    ],
  },
]);
