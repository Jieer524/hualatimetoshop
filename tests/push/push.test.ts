import { describe, expect, it } from 'vitest';
import { allowedPushEndpoint, localHour, reminderPayload } from '../../supabase/functions/_shared/push';

describe('push safety and content', () => {
  it('accepts only known HTTPS push service origins', () => {
    expect(allowedPushEndpoint('https://fcm.googleapis.com/fcm/send/abc')).toBe(true);
    expect(allowedPushEndpoint('https://updates.push.services.mozilla.com/wpush/v2/abc')).toBe(true);
    expect(allowedPushEndpoint('https://web.push.apple.com/abc')).toBe(true);
    expect(allowedPushEndpoint('http://fcm.googleapis.com/a')).toBe(false);
    expect(allowedPushEndpoint('https://fcm.googleapis.com.evil.test/a')).toBe(false);
    expect(allowedPushEndpoint('https://user@fcm.googleapis.com/a')).toBe(false);
    expect(allowedPushEndpoint('https://127.0.0.1/a')).toBe(false);
  });

  it('labels the amount as last recorded and distinguishes overdue', () => {
    const english = reminderPayload('Rice', '2026-12-07', '2026-12-07', 1250, 'en');
    expect(english.body).toContain('Last recorded price: MYR 12.50');
    expect(english.body).toContain('Estimated for today');
    const chinese = reminderPayload('米', '2026-12-06', '2026-12-07', null, 'zh-CN');
    expect(chinese.body).toContain('预计日期已过');
    expect(chinese.body).not.toContain('价格');
  });

  it('waits until the household reaches 9 AM', () => {
    expect(localHour('Asia/Kuala_Lumpur', new Date('2026-12-07T00:59:00Z'))).toBe(8);
    expect(localHour('Asia/Kuala_Lumpur', new Date('2026-12-07T01:00:00Z'))).toBe(9);
  });
});
