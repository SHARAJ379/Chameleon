declare module 'pdfjs-dist/legacy/build/pdf.min.mjs' {
  export * from 'pdfjs-dist';
}
declare module 'pdfjs-dist/legacy/build/pdf.worker.min.mjs' {
  export const WorkerMessageHandler: unknown;
}

/** The address of the packed fonts and decoders, made by build/pdf-assets.ts. */
declare module 'virtual:pdf-assets' {
  const url: string;
  export default url;
}

/** The small build of exifr, which reads EXIF, GPS and XMP and nothing else. */
declare module 'exifr/dist/lite.esm.mjs' {
  export * from 'exifr';
}
