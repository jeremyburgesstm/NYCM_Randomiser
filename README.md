# Midnight Prompts

A small page that draws random story prompts from a public Google Sheet of past
NYC Midnight Short Story Challenge assignments. Unofficial; not affiliated with NYC Midnight.

- **Real prompts** shows a prompt exactly as it was assigned.
- **Truly random** draws the genre, subject and character separately, and lets you lock any of them.

## Adding a round

Add a tab to the sheet named like `[2026] Round 2`, with the columns
`Group`, `Genre`, `Subject` and `Character`. The page finds it on the next load.
Tabs without a year in their name are ignored.

Google has no official way to list tabs without an API key, so the page reads the sheet's
public HTML view. If that ever stops working, it falls back to the last tabs it saw, then to
`KNOWN_TABS` in `sheet.js`.

## Running locally

    python3 -m http.server 8123
    node --test tests/*.test.mjs

There is no build step.
