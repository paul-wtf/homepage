import type { APIRoute } from 'astro';
import { loadTil } from '../data/til-load';

const SITE = 'https://paul.wtf';

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function stripTags(html: string): string {
  return html.replace(/<[^>]+>/g, '');
}

export const GET: APIRoute = () => {
  const items = loadTil('de');
  const body = items
    .map((entry, idx) => {
      const title = stripTags(entry.html).slice(0, 100);
      const link = entry.link ?? `${SITE}/#til`;
      const pubDate = new Date(`${entry.date}T00:00:00Z`).toUTCString();
      const guid = `${SITE}/til#${entry.date}-${idx + 1}`;
      return [
        '    <item>',
        `      <title>${escapeXml(title)}</title>`,
        `      <link>${escapeXml(link)}</link>`,
        `      <guid isPermaLink="false">${escapeXml(guid)}</guid>`,
        `      <pubDate>${pubDate}</pubDate>`,
        `      <description>${escapeXml(entry.html)}</description>`,
        '    </item>',
      ].join('\n');
    })
    .join('\n');

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    '  <channel>',
    '    <title>TIL — paul.wtf</title>',
    `    <link>${SITE}</link>`,
    `    <atom:link href="${SITE}/til.xml" rel="self" type="application/rss+xml" />`,
    '    <description>Today I learned notes from paul.wtf</description>',
    '    <language>de</language>',
    ...(body ? [body] : []),
    '  </channel>',
    '</rss>',
    '',
  ].join('\n');

  return new Response(xml, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
};
