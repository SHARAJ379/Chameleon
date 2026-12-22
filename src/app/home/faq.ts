import { REPO_URL } from '../links.ts';

export interface Question {
  question: string;
  answer: string;
  link?: { href: string; label: string };
}

/** The questions on the home page, and in its structured data. The two must say the same. */
export const FAQ: readonly Question[] = [
  {
    question: 'Are my files uploaded?',
    answer:
      'No. The converting happens in your browser. The site’s own files are downloaded to your device, but no server receives or processes yours.',
  },
  {
    question: 'How can I check that?',
    answer:
      'Open your browser’s developer tools, choose the Network tab and convert something. None of the requests carries your file. Or wait for “Works offline”, turn on airplane mode and convert again.',
  },
  {
    question: 'Does it really work offline?',
    answer:
      'Yes. Open it once with a connection and wait for the “Works offline” badge. After that it works without one.',
  },
  {
    question: 'Is it free?',
    answer:
      'Yes. There’s no account and there are no ads. The code is open source under the MIT license.',
  },
  {
    question: 'How big can a file be?',
    answer:
      'Up to 100 MB each. Pictures and PDFs also have limits on pixels and pages, which are lower on devices with less memory. The drop area shows yours.',
  },
  {
    question: 'What can’t it do yet?',
    answer:
      'It can’t convert Word or Excel files, read text from scans (OCR), convert audio or video, or scan pages with your camera.',
  },
  {
    question: 'Will an exam portal accept my photo?',
    answer:
      'No tool can promise that. Each preset shows its official source and the date it was checked. Always confirm with the official notification. Chameleon isn’t affiliated with any exam body.',
  },
  {
    question: 'What happens to location and other hidden details?',
    answer:
      'Converted pictures have location and camera details removed by default. PDF editing tools also remove hidden details by default, and let you keep them.',
  },
  {
    question: 'Who made this and why?',
    answer:
      'Chameleon is an open-source student project, made so you can convert files without handing them to someone else’s server.',
    link: { href: REPO_URL, label: 'See the project on GitHub' },
  },
];
