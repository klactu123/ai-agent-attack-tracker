/* Related articles page: reads data/related.csv. */
(function () {
  'use strict';
  const parseDay = d3.utcParse('%Y-%m-%d');
  const niceDay = d3.utcFormat('%b %-d, %Y');
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  function parseCsv(text) {
    const [head, ...body] = d3.csvParseRows(text);
    return body.filter((r) => r.length > 1).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] == null ? '' : r[i]])));
  }

  d3.text('data/related.csv', { cache: 'no-cache' }).then((t) => {
    const ul = $('related');
    const list = parseCsv(t).sort((a, b) => (b.published || '').localeCompare(a.published || ''));
    for (const r of list) {
      const li = el('li', 'at-rel');
      const meta = el('span', 'at-rel-meta', [r.published ? niceDay(parseDay(r.published)) : '', r.source_name].filter(Boolean).join(' \u00b7 '));
      let title;
      if (/^https?:\/\//.test(r.source_url || '')) {
        title = el('a', 'at-ev', r.title);
        title.href = r.source_url; title.target = '_blank'; title.rel = 'noopener noreferrer';
      } else title = el('span', 'at-ev', r.title);
      li.append(meta, title, el('span', 'at-imp', r.summary || ''));
      ul.append(li);
    }
  }).catch(() => { $('load-error').hidden = false; });
})();
