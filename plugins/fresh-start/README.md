# Fresh start

A long chat costs more with every message, because Claude reads all of it again each time. This mod writes a summary you paste into a new chat, so you can start light and lose nothing.

## Use

1. When a chat passes 150,000 tokens, a row appears above the prompt box: **This chat is long**. Press **Fresh start**.
2. Wait for **Summary copied**.
3. Start a new chat, paste and send. The new Claude says what it would do next and waits for your OK.

**Not now** hides the row until the chat has grown by another 100,000 tokens.

`/fresh` does the same in a chat of any length. `/fresh show` prints the last summary again.

## What it costs

One request each time you press it, and nothing otherwise. While the chat is still in Claude's short-term cache, the chat's own model writes the summary and reads the chat at the cheap rate. After a longer pause Sonnet writes it from the words of the chat, without what the tools printed.

## Good to know

- Passwords and keys it recognizes are masked before the summary is copied. Look it over all the same before you paste it anywhere else.
- To see the row sooner or later, change **longAt** in the plugin's settings.

## Turn it on

```
/plugin marketplace update sidg1013-plugins
/plugin install fresh-start@sidg1013-plugins
```

Pick the user scope so it loads in every chat. The buttons show in the desktop app, the terminal and VS Code. On an iPad, a phone or the web there are no buttons, so type the command instead.
