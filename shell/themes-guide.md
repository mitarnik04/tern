# Tern themes

This folder holds the user's own color themes for **Tern**, a Windows terminal for coding agents.
Each `*.json` file here is one theme. Tern watches the folder: a saved file shows up in
*Settings → Theme* right away, and if it is the active theme, the whole window repaints at once.

You are probably an agent started in this folder to write a theme. Ask the user for a mood if they
haven't given one (a place, a time of day, a material, a favorite editor theme…), then write the file.
Don't touch `AGENTS.md`, `CLAUDE.md` or the `builtin` folder: Tern rewrites them.

## Starting from a built-in theme

`builtin/` holds Tern's built-in themes in the same format, one file each (e.g. `builtin/lagune.json`).
Each has its German `name` and English `nameEn`: the user may use either ("Lagune" or "Lagoon",
"Dämmerung" or "Dusk"). When the user wants "like X, but …", copy that file to this folder under a new
name, change the `name` (and drop `nameEn`), and apply only the requested changes. Keep the other colors,
and re-check contrast for every color you touch. Never edit files in `builtin/`: they are only a reference
and changes there are lost. The user's own themes are the `*.json` files directly in this folder.

## File format

File name = theme id: lowercase, words joined with `-`, e.g. `nordsee-morgen.json`.

```json
{
  "name": "Nordsee Morgen",
  "mood": "Cold North Sea at dawn: slate water, foam, a strip of apricot light.",
  "dark": true,
  "bg": "#16232b",
  "fg": "#e4ecef",
  "accent": "#ffb381",
  "cursor": "#ffb381",
  "selection": "#2f4652",
  "ansi": [
    "#22333d", "#ee8a87", "#7fc49a", "#d6b066", "#79b4ea", "#c89ad8", "#5cc4c9", "#bccbd2",
    "#6d808a", "#ffbab6", "#a6e9bd", "#f8d38d", "#addaff", "#efc3fd", "#8aebef", "#f2f7f9"
  ]
}
```

| Key | Required | What it colors |
|---|---|---|
| `name` | yes | Shown in the theme picker (max 40 characters). |
| `mood` | no | One line describing the idea. |
| `dark` | no, default `true` | `false` for a light theme (light background, dark text). |
| `bg` | yes | Window background. The sidebar, panels and cards are derived from it. |
| `fg` | yes | Main text in the terminal and the UI. Muted text and borders are derived from it. |
| `accent` | yes | Buttons, selection marks, focus rings, the prompt arrow. The theme's signature color. |
| `cursor` | no, default `accent` | Terminal cursor. |
| `selection` | no | Background of selected text. Default: a mix of `bg` and `fg`. |
| `ansi` | yes | The 16 terminal colors, in this order: black, red, green, yellow, blue, magenta, cyan, white, then the bright variants of the same eight. |

All colors are 6-digit hex (`#rrggbb`). A file that is invalid JSON or misses a required key is
listed as broken in the picker, so check it parses.

## Where the colors end up

- **Claude Code** (with *Theme: Dark mode (ANSI colors only)* in `/config`) draws its whole UI from `ansi`,
  e.g. diffs in red and green and dim text in bright black (8).
- **OpenCode** gets a theme called `tern` generated from this file: `accent` becomes its primary color,
  `ansi` colors map to syntax highlighting and status colors; panels are shades of `bg`.
- **Shell**: the prompt and command output use the `ansi` colors as usual.

## Rules for a good theme

1. **Contrast.** Every `ansi` color from 1 to 15 should reach at least 4.5:1 contrast against `bg`
   (WCAG). `fg` should reach 7:1 or more. Bright black (8) is used for dim text: aim for about 4:1.
2. **Black (0)** is used as a surface (highlighted lines, boxes), not as text: make it a bit lighter
   than `bg` in a dark theme (darker in a light theme), clearly visible but quiet.
3. **White (7)** is a soft text color just below `fg`; **bright white (15)** is close to `fg` or brighter.
4. **Bright variants** (9–14) are the same hues as 1–6, lighter and a little more saturated.
5. **Keep hues recognizable**: red should read as red (errors, deletions), green as green (success,
   additions), yellow as yellow (warnings). Tint them toward the mood, but don't swap them.
6. **One signature.** Let `accent` carry the personality; `bg` sets the atmosphere. Avoid pure
   `#000000` / `#ffffff` backgrounds: a slight tint looks better under Tern's translucent window.
7. Building the palette in OKLCH (equal lightness steps, hue rotated per color) gives even, balanced
   results. Verify the contrast numbers before saving, e.g. with a short script.

After writing the file, tell the user to pick it in *Settings → Theme* (it's listed under the
built-in themes). They can ask you for changes; each save shows up in Tern immediately.
