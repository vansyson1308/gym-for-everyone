/**
 * Network log for the privacy test (MS-3): every request the browser makes,
 * from the page and its workers, through a context route. A request to any
 * origin other than the page's own is recorded and aborted.
 */
import type { BrowserContext, Page } from '@playwright/test';

export type Logged = {
  mode: string;
  method: string;
  type: string;
  url: string;
  sameOrigin: boolean;
};

export class NetLog {
  readonly entries: Logged[] = [];
  mode = 'load';
  constructor(readonly origin: string) {}

  async attach(context: BrowserContext): Promise<void> {
    await context.route('**/*', async (route) => {
      const req = route.request();
      const url = req.url();
      const sameOrigin = new URL(url).origin === this.origin;
      this.entries.push({
        mode: this.mode,
        method: req.method(),
        type: req.resourceType(),
        url,
        sameOrigin,
      });
      if (sameOrigin) await route.continue();
      else await route.abort('blockedbyclient');
    });
    // WebSockets do not go through route().
    context.on('page', (p) => this.watchSockets(p));
  }

  watchSockets(page: Page): void {
    page.on('websocket', (ws) => {
      this.entries.push({
        mode: this.mode,
        method: 'WS',
        type: 'websocket',
        url: ws.url(),
        sameOrigin: new URL(ws.url()).origin === this.origin,
      });
    });
  }

  outside(): Logged[] {
    return this.entries.filter((e) => !e.sameOrigin);
  }

  /** Markdown table: one row per mode, path and type, with a count. */
  table(): string {
    const rows = new Map<string, { e: Logged; n: number }>();
    for (const e of this.entries) {
      const u = new URL(e.url);
      const where = e.sameOrigin
        ? u.pathname.replace(/\/assets\/[^/]+$/, '/assets/*')
        : e.url;
      const key = `${e.mode}|${e.method}|${e.type}|${where}|${e.sameOrigin}`;
      const cur = rows.get(key);
      if (cur) cur.n++;
      else rows.set(key, { e: { ...e, url: where }, n: 1 });
    }
    const lines = [
      '| Chế độ | Phương thức | Loại | Đường dẫn | Cùng nguồn | Số lần |',
      '| --- | --- | --- | --- | --- | --- |',
    ];
    for (const { e, n } of rows.values()) {
      lines.push(
        `| ${e.mode} | ${e.method} | ${e.type} | \`${e.url}\` | ${e.sameOrigin ? 'có' : '**KHÔNG**'} | ${n} |`
      );
    }
    return lines.join('\n');
  }
}
