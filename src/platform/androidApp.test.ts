import { describe, expect, it } from 'vitest';
import { isAndroidBrowser } from './androidApp';

describe('isAndroidBrowser', () => {
  it('reconnaît un navigateur Android', () => {
    expect(
      isAndroidBrowser(
        'Mozilla/5.0 (Linux; Android 14; FP5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36',
      ),
    ).toBe(true);
  });

  it('écarte un ordinateur ou un iPhone', () => {
    expect(
      isAndroidBrowser(
        'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36',
      ),
    ).toBe(false);
    expect(
      isAndroidBrowser(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148',
      ),
    ).toBe(false);
  });
});
