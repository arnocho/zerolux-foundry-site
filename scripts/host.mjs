// What the host adds around the files of web/: the response headers of web/vercel.json.
// The local server and the browser tests send the same ones, so a rule that would break a
// page is seen before it is published.
import { readFileSync } from 'node:fs';

const rules = JSON.parse(readFileSync(new URL('../web/vercel.json', import.meta.url), 'utf8')).headers
  .map(rule => ({ match: new RegExp(`^${rule.source}$`), headers: rule.headers }));

// `path` is the address asked for, from the root of the site, such as /en/docs.html.
export const headers = path => rules.filter(rule => rule.match.test(path)).flatMap(rule => rule.headers);
