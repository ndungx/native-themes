# Native Themes

Twelve live ASCII wallpapers and five color themes for the Claude desktop app, painted through the app's own theme
API. Pick one from a strip above the prompt with `/looks`.

This is a rework of [claude-desktop-themes](https://github.com/0toshigami/claude-desktop-themes) by 0toshigami.
The looks come from there. The scenes are redrawn as GPU shaders, so no browser extension is needed.

- **Live wallpapers:** Moonlit, Clawd, Cloud Drift, Honu Lagoon, Koi Pond, Jellyfish, Lantern Night, Fireflies,
  Neon Rain, Sakura Dusk, Snow Cabin, Star Voyage
- **Color themes:** Sunset Cloud, Sakura, Terminal, Night Sea, Old Paper

## Install

At the prompt of a Claude Code terminal session:

```
/plugin install native-themes --marketplace ndungx/native-themes
```

From a shell:

```bash
claude plugin marketplace add ndungx/native-themes
claude plugin install native-themes@native-themes
```

In the desktop app: click **+** next to the prompt box, then **Plugins**, **Add marketplace** with
`ndungx/native-themes`, then **Add plugin**.

## Use

Type `/looks` in a session and press a theme's name. Press **Claude** to go back to Claude's own colors.

With a live wallpaper on, the strip also has:

- **motion:** off by default. A moving wallpaper runs on the GPU all the time and uses more power.
- **chat backdrop:** how strongly the area behind the chat is covered, to keep the text easy to read.
- **Redraw:** paints the wallpaper again if it has disappeared.

The choice is kept in `~/.claude/native-themes.json` and shared by all sessions. Other open sessions pick it up at
their next turn.

### If the wallpaper disappears

When the GPU fails, the app takes the wallpaper down and keeps it down. A new session brings it back, and so does
**Redraw**. After two failures within ten minutes the app rests all wallpapers for five minutes, and neither can
shorten that. If it happens often, turn motion off.

### Your own color themes

Put a `<id>.json` file in `~/.claude/themes-for-claude/`:

```json
{ "id": "my-theme", "name": "My Theme", "tagline": "Optional", "bg": "#101418", "text": "#e6edf3", "accent": "#ff8a6b", "font": "mono" }
```

`font` is optional: `mono` or `serif`.

## Develop

```bash
claude plugin validate .
claude plugin test .
```

## Credits and license

[MIT](LICENSE). The original themes and scenes are copyright 0toshigami.

`hooks/make-colors.js` and `hooks/make-colors.d.ts` are generated files that ship with Claude Code for use in mods.
They are copied unchanged and are not covered by this license.

This is a community mod. It is not made or endorsed by Anthropic. Claude, Claude Code and Clawd belong to Anthropic.
