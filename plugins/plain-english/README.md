# Plain English

Redoes Claude's last answer as short, numbered steps in everyday words.

## Use

- **Button:** after a longer answer, **Plain English** appears above the prompt box. Press it and the short version comes right under the answer.
- **Command:** `/plain`

Facts, numbers, warnings, links and commands stay as they were. Claude sees the short version too, so you can say "do step 2".

## What it costs

One small Sonnet request each time you press it. It reads only your last question and the last answer, not the whole chat.

## Turn it on

```
/plugin marketplace update sidg1013-plugins
/plugin install plain-english@sidg1013-plugins
```

Pick the user scope so it loads in every chat. The buttons show in the desktop app, the terminal and VS Code. On an iPad, a phone or the web there are no buttons, so type the command instead.
