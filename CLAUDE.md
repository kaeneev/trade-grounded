# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Running the Dashboard

```bash
# Start the local server (port 8080)
python3 server.py

# Start Cloudflare tunnel for remote access (run once, keep terminal open)
/Users/keennvv/bin/cloudflared tunnel --url http://localhost:8080 > logs/tunnel.log 2>&1 &

# Get the current tunnel URL (also copies to clipboard)
bash url.sh
```

Open `http://localhost:8080` in a browser. There is no build step — Babel transpiles JSX at runtime in the browser.

## Architecture

### No bundler, no npm

This is a zero-build React 18 app. All dependencies (React, GridStack, Chart.js, xlsx, Babel standalone) are loaded from CDN. JSX is transpiled in the browser at runtime via Babel standalone. There is no `package.json` at the root.

### Entry point and load order

`index.html` is the single entry point. It loads component files as `<script type="text/babel">` in this order, which must be preserved:

1. `tweaks-panel.jsx` — defines `window.TweaksPanel`, `window.TweakSection`, etc. and the `useTweaks` hook
2. `components/HomeTab.jsx` — main dashboard tab (GridStack widget layout)
3. `components/CalcTab.jsx` — position size calculator
4. `components/SessionLogTab.jsx` — daily rules compliance tracker
5. `components/PremarketShared.jsx` — PM constants, palette, and `window.PM` / `window.PM_STORE` utilities
6. `components/PremarketModal.jsx` — ticker detail modal for premarket prep
7. `components/PremarketViews.jsx` — month/week/day view renderers
8. `components/PremarketTab.jsx` — top-level premarket tab component

### Global window namespace (no imports/exports)

Since there's no module system, `index.html` exposes shared utilities on `window`:

| Global | Defined in | Purpose |
|---|---|---|
| `window.C` | `index.html` | Current color palette object (dark or light) |
| `window.BE_THRESHOLD` | `index.html` | `50` — P&L within ±$50 is break-even, not win/loss |
| `window.getLogoUrl(symbol)` | `index.html` | Returns TradingView S3 logo URL for a ticker |
| `window.TickerLogo` | `index.html` | React component: circular ticker logo with fallback |
| `window.fmtCurrency(v)` | `index.html` | Formats a number as `$1,234.56` |
| `window.useIsMobile()` | `index.html` | React hook: returns `true` when `window.innerWidth <= 768` |
| `window.PM` | `PremarketShared.jsx` | Date/key utilities for premarket prep |
| `window.PM_STORE` | `PremarketShared.jsx` | localStorage load/save for premarket prep data |

Component files access the palette via `getC()` (a local alias for `window.C`) or directly as `window.C`.

### Data persistence and sync

All state lives in `localStorage`. A monkey-patched `localStorage.setItem` auto-syncs writes to the server with a 400ms debounce:

```
localStorage write → scheduleSync() → pushToServer() → POST /data → data.json
```

Keys synced to server: `ibkr_trades`, `trade_journals`, `custom_setups`, `trade_plan_log`, `session_logs`, `start_bal`, `cash_flows`.

On page load, `data.json` is fetched synchronously (XHR, 1s timeout) and written to localStorage if the server has newer data. A hardcoded snapshot in `injectRealData()` is the fallback when localStorage is empty and the server is unreachable.

### Server

`server.py` — Python stdlib HTTP server, port 8080, no dependencies.
- `GET /data` → returns `data.json`
- `POST /data` → validates JSON, overwrites `data.json`
- All other GETs → static file serving from the project directory

### HomeTab layout (GridStack + React portals)

HomeTab uses GridStack 10 for the draggable/resizable widget grid. Because GridStack manages its own DOM nodes, widgets are rendered via `ReactDOM.createPortal()` into GridStack-owned `div` elements.

**Critical:** GridStack is initialized with `disableOneColumnMode: true`. Without this, GridStack rearranges DOM nodes at narrow widths, breaking portal mount points and causing a black screen.

At ≤768px (`useIsMobile`), GridStack is skipped entirely and widgets render in a simple vertical stack.

### Color system

Two palettes in `index.html` — `DARK_PALETTE` and `LIGHT_PALETTE` — both assigned to `window.C`. Theme toggle updates `window.C` in place and forces a re-render. All colors use `oklch()`. The accent is `#5ABCCC` (cyan). Green = `rgb(93,184,120)`, red = `rgb(224,100,80)`.

### IBKR trade import

`aggregateIBKR()` in `index.html` parses IBKR CSV exports (both sectioned `Trades,Header,…` format and plain CSV). It groups executions by IBKR symbol string to aggregate multi-leg entries into single round-trip trade objects:

```js
{ id, date, openTime, symbol, desc, side, qty, entryPrice, exitPrice, fees, pnl, stopLoss, legs[] }
```

Trade ID format: `{YYYY-MM-DD}-{IBKR symbol with spaces}-{YYYYMMDDHHMMSS}`

### Tabs

| Tab | File | Description |
|---|---|---|
| Home | `components/HomeTab.jsx` | GridStack widget dashboard (equity chart, stats, P&L calendar, symbols, etc.) |
| Trade Log | `index.html` `TradeLogTab` | Sortable trade table with inline journal entries and stop-loss editing |
| Premarket | `components/PremarketTab.jsx` + `PremarketShared/Modal/Views.jsx` | Daily watchlist prep: sentiment, structure, key levels, notes per ticker |
| Session Log | `components/SessionLogTab.jsx` | Per-day rules compliance (4 fixed rules), streak tracking |
| Calc | `components/CalcTab.jsx` | Position sizing / risk calculator |

### Cloudflare Workers (future/unused)

`workers/` contains a Cloudflare D1 schema (`schema.sql`) and a Worker entry point (`workers/src/index.js`) for a planned multi-user backend. This is not currently deployed or connected to the app.

## Key conventions

- **Break-even threshold:** `BE_THRESHOLD = 50`. Always use this constant (not a hardcoded 0) when classifying trades as win/loss/BE.
- **Trades are options:** The dashboard trades 0DTE–weekly equity options. `side: 'long'` means bought calls or puts (bullish or bearish), `side: 'short'` means sold.
- **Date strings are `YYYY-MM-DD`** throughout. Never use `Date` objects for comparison — compare date strings directly.
- **Ticker logos:** Add new symbols to `window.getLogoUrl`'s slug map in `index.html`. Test the slug with `curl -s -o /dev/null -w "%{http_code}" "https://s3-symbol-logo.tradingview.com/{slug}--big.svg"` — must return `200`, not `403`.
- **All styles are inline React styles** — no CSS modules, no Tailwind. The `style.css` file covers only global resets, GridStack overrides, and shared class utilities.
