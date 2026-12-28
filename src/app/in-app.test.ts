import { describe, expect, it, vi } from 'vitest';

vi.stubGlobal('navigator', { userAgent: '' });
const { isInApp } = await import('./in-app.ts');

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const ANDROID = 'Mozilla/5.0 (Linux; Android 15; Pixel 8 Build/BP1A.250305.019';
const VIEW =
  'AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36';

describe('isInApp', () => {
  it.each([
    ['LinkedIn on iPhone', `${IPHONE} Mobile/15E148 [LinkedInApp]/9.31.1`],
    ['LinkedIn on Android', `${ANDROID}; wv) ${VIEW} [LinkedInApp]/4.1.1050`],
    [
      'Instagram on iPhone',
      `${IPHONE} Mobile/22F76 Instagram 385.0.0.30.76 (iPhone15,2; iOS 18_5; en_IN)`,
    ],
    ['Instagram on Android', `${ANDROID}; wv) ${VIEW} Instagram 385.0.0.47.77 Android`],
    ['WhatsApp by name', `${IPHONE} Mobile/15E148 WhatsApp/2.25.20`],
    ['WhatsApp on Android, without its name', `${ANDROID}; wv) ${VIEW}`],
  ])('%s', (_, userAgent) => {
    expect(isInApp(userAgent)).toBe(true);
  });

  it.each([
    ['Safari on iPhone', `${IPHONE} Version/18.5 Mobile/15E148 Safari/604.1`],
    ['Chrome on iPhone', `${IPHONE} CriOS/140.0.0.0 Mobile/15E148 Safari/604.1`],
    ['the app on an iPhone’s home screen', `${IPHONE} Mobile/15E148`],
    [
      'Chrome on Android',
      'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
    ],
    ['Firefox on Android', 'Mozilla/5.0 (Android 15; Mobile; rv:143.0) Gecko/143.0 Firefox/143.0'],
    [
      'Chrome on Windows',
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
    ],
  ])('not %s', (_, userAgent) => {
    expect(isInApp(userAgent)).toBe(false);
  });
});
