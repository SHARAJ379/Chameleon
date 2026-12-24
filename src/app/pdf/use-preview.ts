import type { Size } from '@/engine/image/raster.ts';
import { useEffect, useState } from 'react';
import { runPdf } from './runner.ts';
import { source, type PdfFile } from './use-files.ts';

export interface Preview {
  url: string;
  /** The picture's pixel size, which the page's shape is read from. */
  width: number;
  height: number;
}

/** A large picture of one page, from 0, for placing things on it. */
export function usePreview(file: PdfFile, page: number, side = 900) {
  // Known before the picture is, so that its place can be kept. A4 if the PDF doesn’t say.
  const { width, height } = file.sizes[page] ?? { width: 595, height: 842 };
  const scale = side / Math.max(width, height);
  const expected: Size = { width: width * scale, height: height * scale };
  const [preview, setPreview] = useState<Preview | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let made: string | null = null;
    let left = false;
    const task = runPdf(
      { kind: 'thumbnails', source: source(file), side, only: page },
      {
        thumbnail: (_, blob) => {
          void createImageBitmap(blob).then((bitmap) => {
            if (left) {
              bitmap.close();
              return;
            }
            made = URL.createObjectURL(blob);
            setPreview({ url: made, width: bitmap.width, height: bitmap.height });
            bitmap.close();
          });
        },
      },
    );
    void task.result.then((result) => {
      if (result?.ok === false) setProblem(result.message);
    });
    return () => {
      left = true;
      task.cancel();
      if (made !== null) URL.revokeObjectURL(made);
    };
  }, [file, page, side, tries]);
  const retry = () => {
    setProblem(null);
    setTries(tries + 1);
  };
  return { preview, problem, expected, retry };
}
