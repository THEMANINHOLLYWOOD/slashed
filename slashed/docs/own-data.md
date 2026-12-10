# Your own data

Wrapped can play anyone's year, not only the demo's. Bring a CSV of payments from any bank or card (or a spreadsheet,
or a Wrapped summary) and the same reel, overview and chapters play from it. An agent can do the same through the
Wrapped MCP server, on your own machine.

## Who can see what

The short version: your data stays with you. Nobody else can open it, and that includes the platform.

| | What happens to your data |
|---|---|
| Upload in the browser | The file is read by the page, in your browser. It is never sent anywhere: not to a server, not to the platform, not to an analytics service, not to the Ask model. |
| While it is on screen | Party, Story and Ask are off, because each of them talks to the outside (other people's browsers, or the model that answers questions). The overview says so in one line. A party you were in is left. |
| Where it lives | In the page's memory, while the tab is open. Close the tab or reload and it is gone. |
| Keep on this device | Off unless you turn it on, in the sheet. When on, the summary (never the rows of your file) is kept in this browser's local storage, under `slashed.own.v1`, so it opens again next time. No one else can read another person's browser storage. |
| Forget my data | In the overview's year menu and in the reel's menu. It clears the page's memory and the browser's storage at once, and the demo comes back. |
| Sharing | A share picture or link never names a merchant or a vendor, never carries a wire amount, and never carries your data. The type poster shows your type; a chapter's link points at that chapter's page on the site, never at your data. The Top vendors chapter is never offered for sharing. Nothing is posted unless you post it. |
| The MCP server | It runs on your machine, as you, only for the agent that started it. It reads only the files you name, keeps what it reads in its own memory, and makes no network calls. See **The MCP server** below. |

What the site does load from the internet is the same as the demo: the site itself, three.js, the web fonts and the
globe's textures. None of those requests carries anything from your file.

## In the browser

Open the year menu in the overview (or the slash menu in the reel) and choose **Use your own data**. Pick a file, drop
one on the sheet, or try the sample (`docs/sample-transactions.csv`, a made-up business).

What it reads:

- **CSV, TSV or text** from any bank or card export. The delimiter and the header row are found on their own.
- **Dates** in ISO (2025-03-04), US (3/4/2025), day-first (4/3/2025), with month names (4 Mar 2025), or as Excel serial
  numbers. When a file cannot say which way round its dates are (no day above 12), the sheet asks.
- **Amounts** with currency symbols, thousands commas or dots, decimal commas, parentheses or minus signs for money out,
  and CR/DR. A single amount column, or money out and money in in two columns. Whether money out is written positive
  or negative is worked out, and can be changed.
- **Excel (.xlsx)**: the first sheet. It is a zip of XML, opened with what the browser already has; nothing is added to
  the page for it. Older `.xls`, Numbers, PDF and OFX files are not read: the sheet asks for a CSV.
- **A Wrapped summary** (`.json`, below), such as one the MCP server saved.

The sheet then shows which column it took for each thing (date, amount, merchant, category, country, card, time), lets
each be changed, and says which chapters the file can make and which drop out, and why. The year with the most payments
is played; another can be picked. The business's name and a first name are optional ("Your business" otherwise).

Transfers, card payments and balance moves are left out. Refunds are not counted as spend. Rows that say cashback or
interest are counted as money that came back.

### Merchants

Statement descriptions are cleaned the same way on the page and in the MCP server, from one file of rules,
`assets/own-rules.json`: processor prefixes (`SQ *`, `TST*`, `PAYPAL *`), store numbers, card numbers, phone numbers,
cities, states, and legal suffixes come off, and the same merchant written different ways is grouped. About 140 known
vendors are recognised by name ("AMZN Mktp US*2K3" is Amazon, "GOOGLE *ADS123" is Google Ads) and get their category
and, where the site has one, their logo; any other merchant gets its initial in a ring. Categories are the reel's five:
ads, software, travel, inventory, other. An MCC column is used when there is one; a category column next; then the
vendor; then words in the description.

### What drops out

A chapter plays only when the file can say something true for it:

| Chapter | Needs |
|---|---|
| Volume, Biggest day | Dates and amounts. Always there. |
| Cards | A card column with two or more cards in it. |
| Top vendors | Three or more merchants. |
| Spend mix | Merchants whose kind of spend is known, not nearly all "other". |
| Peak hour | Times on at least half the rows, and an hour that stands out. |
| Countries | A country column with payments in three or more countries besides home. |
| Your type | Something in the file leaning one way. Types the file cannot speak to (Operator, for agent calls) are not scored. |
| Cashback | Cashback or interest rows in the file. |
| Agents, Time signed in, your rank, your twin | Never. Only the platform has those. |

A thin file (date, amount, description, a few months) makes Volume, Biggest day, Top vendors, Spend mix and Your type.

## Wrapped summary v1

What the reel needs, and nothing more: totals per day, per merchant per month, per country, per hour. No rows, no
descriptions as the bank wrote them, no card numbers. The browser and the MCP server both make it the same way
(CSV → summary → the year the reel plays), and both read it.

```json
{
  "format": "slashed-summary",
  "version": 1,
  "year": 2025,
  "name": "Fernhill Goods",
  "first": "Rosa",
  "currency": "USD",
  "home": "US",
  "range": ["2025-01-01", "2025-12-31"],
  "daily": [1240.5, 0, 312.18, "... one number per day of the year, 365 or 366"],
  "payments": 1423,
  "merchants": [
    { "name": "Google Ads", "category": "ads", "total": 995277.57, "count": 161, "monthly": [80000, "... 12 numbers"] }
  ],
  "others": { "merchants": 12, "software": 3, "total": 4210.5, "monthly": ["... 12 numbers"], "categories": { "other": 4210.5 } },
  "countries": [
    { "code": "CN", "total": 69374.37, "payments": 12, "monthly": ["... 12"], "biggest": 18200, "biggest_date": "2025-11-18",
      "first_date": "2025-02-03", "vendors": 3, "category": "inventory" }
  ],
  "hours": [31, 45, 40, "... 24 counts of payments, midnight first"],
  "cards": { "count": 8, "monthly": [3, 0, 1, "... 12: cards first used each month"] },
  "biggest_charge": 86420,
  "cashback": 23700.51,
  "yield": 0,
  "prior": { "year": 2024, "spend": 2100000, "months": 12 }
}
```

Required: `format`, `version`, `year`, and `daily` (365 or 366 numbers, January 1 first). Everything else is optional,
and a chapter whose field is missing drops out.

| Field | Meaning |
|---|---|
| `name`, `first` | The business's name (60 characters) and a first name (30). Shown on the cards and the pack. |
| `currency` | ISO code. The reel writes money with its symbol ($, €, £, ¥ and others). |
| `home` | Two-letter country code. Payments elsewhere are "abroad". |
| `range` | First and last day with a payment. |
| `merchants` | Up to 500, largest first. `category` is one of `ads`, `saas`, `travel`, `inventory`, `other`. |
| `others` | The merchants past 500, added up. |
| `countries` | Payments outside `home`, by country. |
| `hours` | Counts of payments by hour of day. |
| `cards` | How many cards, and in which month each was first used. |
| `biggest_charge`, `cashback`, `yield` | The largest single payment; money back; interest. |
| `prior` | Last year's spend, for the climb from one year to the next (used only with 10 or more months of both). |

## Opening a summary from an agent

The MCP server can hand a summary to the site in three ways. The first two are private.

1. **A file.** `save_summary` writes the summary to a path you name, readable by you alone (permissions 0600). Open
   https://slashed.inchipala.com, choose **Use your own data**, and pick the file. It is read in the browser like any
   other file.
2. **A one-time link.** `open_reel` returns a link like
   `https://slashed.inchipala.com/#src=http://127.0.0.1:53817/Zk2…`. The summary is served by the MCP server itself,
   from your own machine (127.0.0.1), on a random port, under a random 128-bit token, for one request, for 60 seconds,
   and only to the Wrapped site's own pages (https://slashed.inchipala.com, https://slashed-tau.vercel.app, and a copy
   on localhost). The page fetches it once, without cookies, and takes the link out of the address bar. After that
   the link is dead: anyone who sees it later gets nothing. The part after `#` never reaches the site's server.
   Chrome may ask once whether the site may talk to devices on your network; say yes, or use a file. Safari may refuse
   an https page reaching 127.0.0.1 at all: use a file.
3. **A link with the data in it.** `reel_link` puts the summary itself into the link (`#mine=…`, compressed). The page
   reads it and takes it out of the address bar at once, and the part after `#` never reaches the site's server, but
   the link is your data: anyone who gets it can open it, and it stays in your browser history like any link you
   opened. It is for you, on your own machine. Never share it. The tool says so every time.

## The MCP server

`mcp/slashed_mcp.py`: Python 3, standard library only, nothing to install. It speaks MCP over stdio (JSON-RPC 2.0,
protocol version 2025-06-18) and reads the same rules file as the site, so it must stay inside the `slashed/` folder.

### Set it up

Claude Code:

```bash
claude mcp add slashed -- python3 /abs/path/to/repo/slashed/mcp/slashed_mcp.py
```

Claude Desktop (`~/Library/Application Support/Claude/claude_desktop_config.json` on a Mac):

```json
{
  "mcpServers": {
    "slashed": {
      "command": "python3",
      "args": ["/abs/path/to/repo/slashed/mcp/slashed_mcp.py"],
      "env": { "SLASHED_DATA_DIR": "/Users/you/Documents/statements" }
    }
  }
}
```

`SLASHED_DATA_DIR` is optional: with it, the server reads and writes only inside that folder.

### Tools

| Tool | What it does |
|---|---|
| `load_transactions(path, delimiter?, date_order?, sign?)` | Reads a CSV, TSV, .xlsx or Wrapped summary you name. Says what it read and how it mapped each column. Replaces anything loaded before. |
| `describe()` | Rows, payments, date range, each column with an example, the mapping, years, edits, and which chapters the data makes and which drop out. |
| `set_mapping(date?, amount?, money_out?, money_in?, merchant?, category?, country?, card?, time?, mcc?, type?, currency?, date_order?, sign?)` | Says which column is which, by header or index. |
| `query(by, year?, filter?, top?, sort?)` | Totals, counts and averages by month, day, weekday, hour, merchant, category, country or card. Filters: merchant, category, country, month, min and max amount, words in the description. |
| `edit(rename?, merge?, exclude?, include?, category?, business_name?, first_name?, year?, home?, reset?)` | Tidies the data before it becomes a reel. In memory only. |
| `summary(year?)` | The Wrapped summary, returned to the agent. |
| `save_summary(path, year?)` | Writes the summary to a file readable by you alone. |
| `open_reel(year?, site?)` | The one-time local link (above). |
| `reel_link(year?, site?)` | The link with the data in it (above), with its warning. |
| `forget()` | Drops everything loaded from memory and closes any open handoff. |

A session goes: load the file, look at `describe`, fix the mapping if needed, tidy merchants with `edit`, ask
questions with `query`, then `open_reel` or `save_summary`.

### What it will and will not do

- It runs as you, over stdio, for the client that started it. It listens on no network, except the one-time handoff
  on 127.0.0.1 described above, which closes after one request or 60 seconds.
- It makes no outbound network calls. There is no telemetry.
- It reads only paths you name, and only regular files (not folders, devices or pipes), up to 64 MB. With
  `SLASHED_DATA_DIR` set, nothing outside that folder. `.xlsx` files are opened as zip and XML, refusing anything with
  a document type or entities in it.
- It writes only with `save_summary`, only to the path you name, with permissions 0600, never through a link.
- What it reads stays in its own memory until `forget` or until the agent stops it. Nothing is cached on disk.
- Its log (stderr) has counts and errors only: never a row, a name or an amount.

### Try it by hand

```bash
printf '%s\n' \
  '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"me","version":"0"}}}' \
  '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"load_transactions","arguments":{"path":"'"$PWD"'/slashed/docs/sample-transactions.csv"}}}' \
  '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"query","arguments":{"by":"category"}}}' \
  | python3 slashed/mcp/slashed_mcp.py
```
