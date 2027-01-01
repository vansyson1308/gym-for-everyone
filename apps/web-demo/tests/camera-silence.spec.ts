/** Browser transport test with Chromium's fake camera; no live person. */
import { expect, test } from '@playwright/test';

type StatsWindow = Window & { __gfeCameraStats?: { detections: number } };

for (const fallback of [false, true]) {
  test(
    fallback
      ? 'the RAF camera reports an unchanged video clock'
      : 'the live camera reports a stopped callback and then recovers',
    async ({ page, context }) => {
      test.skip(
        test.info().project.name !== 'chromium',
        'needs the fake camera'
      );
      await context.grantPermissions(['camera']);
      await page.setViewportSize({ width: 320, height: 568 });
      await page.addInitScript((useRaf) => {
        const gate = { stopped: false };
        Object.assign(window, { __gfeTestCameraGate: gate });
        if (useRaf) {
          Object.defineProperty(
            HTMLVideoElement.prototype,
            'requestVideoFrameCallback',
            { value: undefined }
          );
          const descriptor = Object.getOwnPropertyDescriptor(
            HTMLMediaElement.prototype,
            'currentTime'
          )!;
          let frozen: number | null = null;
          Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', {
            ...descriptor,
            get() {
              const current = descriptor.get!.call(this) as number;
              if (gate.stopped) return (frozen ??= current);
              frozen = null;
              return current;
            },
          });
          return;
        }
        const rvfc = HTMLVideoElement.prototype.requestVideoFrameCallback;
        HTMLVideoElement.prototype.requestVideoFrameCallback = function (cb) {
          return rvfc.call(this, (now, metadata) => {
            if (!gate.stopped) cb(now, metadata);
            else {
              const timer = window.setInterval(() => {
                if (gate.stopped) return;
                clearInterval(timer);
                rvfc.call(this, cb);
              }, 50);
            }
          });
        };
      }, fallback);
      await page.goto('./#/camera?go=1');
      await page.getByTestId('setup-start').click();
      await expect(page.getByTestId('precheck')).toBeVisible({
        timeout: 120_000,
      });
      await expect
        .poll(() =>
          page.evaluate(
            () => (window as StatsWindow).__gfeCameraStats?.detections ?? 0
          )
        )
        .toBeGreaterThan(2);
      await expect(page.getByTestId('camera-stalled')).toHaveCount(0);
      const toggle = async (stopped: boolean) =>
        page.evaluate((value) => {
          (
            window as unknown as { __gfeTestCameraGate: { stopped: boolean } }
          ).__gfeTestCameraGate.stopped = value;
        }, stopped);
      await toggle(true);
      const warning = page.getByTestId('camera-stalled');
      await expect(warning).toBeVisible({ timeout: 5000 });
      await expect(warning).toContainText('Camera chưa gửi hình ảnh mới');
      await expect(warning).toBeInViewport({ ratio: 0.95 });
      const count = await page.evaluate(
        () => (window as StatsWindow).__gfeCameraStats?.detections ?? 0
      );
      await page.waitForTimeout(1000);
      expect(
        await page.evaluate(
          () => (window as StatsWindow).__gfeCameraStats?.detections ?? 0
        )
      ).toBe(count);
      await toggle(false);
      await expect(warning).toHaveCount(0, { timeout: 5000 });
      await expect
        .poll(() =>
          page.evaluate(
            () => (window as StatsWindow).__gfeCameraStats?.detections ?? 0
          )
        )
        .toBeGreaterThan(count);
      await expect(page.getByTestId('precheck')).toBeVisible();
    }
  );
}
