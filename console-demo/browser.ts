/**
 * Runs the console's made-up factory inside the page. The console keeps calling its usual paths; they are answered
 * from memory here, so the trial needs no engine, no account and no network.
 */
import { mockApi } from 'console-mock';
import './notice.css';

type Listener = (chunk?: unknown) => void;
type Handler = (req: unknown, res: unknown, next: () => void) => void;

let handler: Handler | undefined;
const plugin = mockApi() as unknown as { configureServer(server: unknown): void };
plugin.configureServer({ httpServer: null, middlewares: { use: (fn: Handler) => { handler = fn; } } });

const local = (url: URL) => url.origin === location.origin && /^\/(api|proof)(\/|$)/.test(url.pathname);

interface Answer { status: number; headers: Record<string, string>; body: string }
/** Plays one request through the same middleware the development server uses. */
function ask(url: URL, method: string, body: string, stream?: (line: string) => void) {
  const on: Record<string, Listener[]> = {};
  const emit = (name: string, value?: unknown) => on[name]?.forEach((fn) => fn(value));
  const req = {
    url: url.pathname + url.search, method, headers: {},
    on(name: string, fn: Listener) {
      (on[name] ??= []).push(fn);
      // The body follows as soon as the handler asks for its end, like a short request would.
      if (name === 'end') queueMicrotask(() => { if (body) emit('data', { toString: () => body }); emit('end'); });
      return req;
    },
    destroy() { emit('close'); },
  };
  const done = new Promise<Answer>((resolve) => {
    const headers: Record<string, string> = {};
    const res = {
      statusCode: 200,
      setHeader(name: string, value: string) { headers[name] = value; },
      writeHead(status: number) { res.statusCode = status; return res; },
      write(line: string) { stream?.(line); return true; },
      end(text = '') { resolve({ status: res.statusCode, headers, body: text }); },
    };
    const missing = () => resolve({ status: 404, headers: {}, body: '' });
    if (handler) handler(req, res, missing); else missing();
  });
  return { done, close: () => emit('close') };
}

const network = window.fetch.bind(window);
window.fetch = async (input, init) => {
  const request = input instanceof Request ? input : null;
  const url = new URL(request?.url ?? String(input), location.href);
  if (!local(url)) return network(input, init);
  const { status, headers, body } = await ask(url, init?.method ?? request?.method ?? 'GET', String(init?.body ?? '')).done;
  init?.signal?.throwIfAborted();
  return new Response(body, { status, headers });
};

class LocalEventSource {
  static readonly CONNECTING = 0; static readonly OPEN = 1; static readonly CLOSED = 2;
  readyState = 0;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  private link: { close(): void };
  constructor(path: string) {
    this.link = ask(new URL(path, location.href), 'GET', '', (line) => queueMicrotask(() => {
      if (this.readyState === 2) return;
      if (this.readyState === 0) { this.readyState = 1; this.onopen?.(); }
      this.onmessage?.({ data: /^data: (.*)$/m.exec(line)?.[1] ?? '' });
    }));
  }
  close() { this.readyState = 2; this.link.close(); }
}
window.EventSource = LocalEventSource as unknown as typeof EventSource;

// Pictures are asked by the browser itself, not through fetch: hand it the drawing directly. React writes the
// address twice, as an attribute then as a property.
const attribute = Element.prototype.setAttribute;
const source = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src') as PropertyDescriptor;
const drawn = (value: unknown): value is string => String(value).startsWith('/api/');
async function draw(image: HTMLImageElement, path: string) {
  const svg = await (await window.fetch(path)).text();
  attribute.call(image, 'src', `data:image/svg+xml,${encodeURIComponent(svg)}`);
}
Element.prototype.setAttribute = function (name: string, value: string) {
  if (this instanceof HTMLImageElement && name === 'src' && drawn(value)) void draw(this, value);
  else attribute.call(this, name, value);
};
Object.defineProperty(HTMLImageElement.prototype, 'src', {
  ...source, set(value: string) { if (drawn(value)) void draw(this, value); else source.set?.call(this, value); },
});

const french = /^fr\b/i.test(navigator.languages?.[0] ?? navigator.language ?? '');
const notice = document.createElement('a');
notice.className = 'demo-notice';
notice.href = '../';
const label = document.createElement('span'), back = document.createElement('b');
label.textContent = french ? 'Démonstration avec des tickets fictifs' : 'Demo with made-up tickets';
back.textContent = french ? 'Retour au site' : 'Back to the site';
notice.append(label, back);
document.body.append(notice);
