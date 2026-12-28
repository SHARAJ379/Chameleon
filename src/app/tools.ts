export const CATEGORIES = ['Organize', 'Optimize', 'Convert', 'Edit', 'Security'] as const;
export type Category = (typeof CATEGORIES)[number];

export interface Tool {
  /** The address, without the leading slash. */
  path: string;
  name: string;
  category: Category;
  /** One line, shown in the menu. */
  about: string;
  /** Other words a person might search for. */
  keywords: string;
  /** The short name of a tool that the header links to. */
  header?: string;
}

/** Every tool, once. The menu, the search and the routes are all made from this list. */
export const TOOLS: readonly Tool[] = [
  {
    path: 'merge',
    header: 'Merge',
    name: 'Merge PDF',
    category: 'Organize',
    about: 'Join PDFs and pictures into one.',
    keywords: 'combine join append',
  },
  {
    path: 'organize',
    name: 'Organize pages',
    category: 'Organize',
    about: 'Reorder, turn and delete pages, or split a PDF.',
    keywords: 'reorder rotate turn split sort delete',
  },
  {
    path: 'split',
    header: 'Split',
    name: 'Split PDF',
    category: 'Organize',
    about: 'Cut one PDF into several.',
    keywords: 'separate divide pages ranges',
  },
  {
    path: 'rotate',
    name: 'Rotate PDF',
    category: 'Organize',
    about: 'Turn pages the right way up.',
    keywords: 'turn flip sideways upside down orientation',
  },
  {
    path: 'remove-pages',
    name: 'Remove pages',
    category: 'Organize',
    about: 'Delete the pages you don’t want.',
    keywords: 'delete drop cut',
  },
  {
    path: 'extract-pages',
    name: 'Extract pages',
    category: 'Organize',
    about: 'Keep only the pages you want.',
    keywords: 'split select keep pick',
  },
  {
    path: 'compress',
    header: 'Compress',
    name: 'Compress PDF',
    category: 'Optimize',
    about: 'Make a PDF smaller.',
    keywords: 'reduce size smaller shrink kb mb',
  },
  {
    path: 'grayscale',
    name: 'Grayscale PDF',
    category: 'Optimize',
    about: 'Remove the color from every page.',
    keywords: 'black white gray grey print',
  },
  {
    path: '',
    name: 'Image converter',
    category: 'Convert',
    about: 'JPG, PNG, WebP, AVIF and HEIC to each other.',
    keywords: 'photo picture jpg jpeg png webp avif heic gif bmp resize',
  },
  {
    path: 'presets',
    header: 'Exam photos',
    name: 'Exam and form presets',
    category: 'Convert',
    about: 'Photos and signatures sized for exam forms.',
    keywords: 'exam neet jee upsc ssc ibps passport photo signature thumb size kb',
  },
  {
    path: 'passport',
    name: 'Passport photo sheet',
    category: 'Convert',
    about: 'Lay out passport photos to print.',
    keywords: 'print photos sheet 4x6',
  },
  {
    path: 'pdf-to-images',
    name: 'PDF to images',
    category: 'Convert',
    about: 'Save each page as a JPG or PNG.',
    keywords: 'jpg png picture export pages',
  },
  {
    path: 'images-to-pdf',
    name: 'Images to PDF',
    category: 'Convert',
    about: 'Put pictures on PDF pages.',
    keywords: 'jpg png photo scan make pdf',
  },
  {
    path: 'pdf-to-text',
    name: 'PDF to text',
    category: 'Convert',
    about: 'Get the text as a plain text or Markdown file.',
    keywords: 'txt markdown md extract words copy',
  },
  {
    path: 'sign',
    header: 'Sign',
    name: 'Sign PDF',
    category: 'Edit',
    about: 'Draw, type or upload a signature and place it.',
    keywords: 'signature autograph sign',
  },
  {
    path: 'signature',
    name: 'Signature maker',
    category: 'Edit',
    about: 'Make a clean signature, or size one for an exam.',
    keywords: 'signature png transparent exam',
  },
  {
    path: 'page-numbers',
    name: 'Page numbers',
    category: 'Edit',
    about: 'Number the pages.',
    keywords: 'number pages footer header',
  },
  {
    path: 'watermark',
    name: 'Watermark',
    category: 'Edit',
    about: 'Put text or a picture over the pages.',
    keywords: 'stamp confidential draft logo',
  },
  {
    path: 'crop-pdf',
    name: 'Crop PDF',
    category: 'Edit',
    about: 'Trim the margins.',
    keywords: 'trim margins cut',
  },
  {
    path: 'protect',
    name: 'Protect PDF',
    category: 'Security',
    about: 'Lock a PDF with a password.',
    keywords: 'password encrypt lock aes secure',
  },
  {
    path: 'unlock',
    name: 'Unlock PDF',
    category: 'Security',
    about: 'Remove a password you know.',
    keywords: 'password decrypt open remove',
  },
  {
    path: 'metadata',
    name: 'Hidden details cleaner',
    category: 'Security',
    about: 'See and remove location, author and device details.',
    keywords: 'metadata exif gps privacy author strip clean location',
  },
];

/** The tool that an address belongs to. The address of a preset belongs to the presets. */
export function toolAt(pathname: string): Tool | undefined {
  const first = pathname.split('/')[1];
  return TOOLS.find(({ path }) => path === first);
}

/** What matches a search, by name, category, words and description. An empty search matches all. */
export function search(tools: readonly Tool[], query: string): Tool[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...tools];
  return tools.filter((tool) => {
    const haystack = `${tool.name} ${tool.category} ${tool.about} ${tool.keywords}`.toLowerCase();
    return words.every((word) => haystack.includes(word));
  });
}
