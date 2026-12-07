# AI Agent Attack Tracker

A static page that tracks publicly reported intrusions carried out or driven by AI agents: daily counts, a running 30-day trend, a world map of targeted countries, and a list of every report with its source.

## Files

- `index.html`, `style.css`, `app.js` — the page. No build step and no outside requests.
- `data/incidents.csv` — one row per reported record. This is the only file that changes day to day.
- `data/meta.json` — when the data was last checked (`updated_at`, ISO 8601 UTC).
- `data/countries-110m.json`, `vendor/` — map outline and libraries (see THIRD_PARTY_NOTICES.md).

## Data columns

`reported,event,impact,target,region,actor,actor_type,tools,artex,outcome,record_type,source_name,source_url,countries`

- `record_type`: Incident, Advisory, Research or Milestone. Only incidents are counted.
- `countries`: targeted countries separated by `;`, spelled as in Natural Earth (for example "United States of America").

## Preview locally

    python3 -m http.server 8000

then open http://localhost:8000. Opening `index.html` directly from disk will not load the data.

## Caveats

Compiled with AI assistance from vendor research, government advisories and news coverage. Some claims are disputed by the named victims and attribution is often low or moderate confidence. Check each source before citing it.
