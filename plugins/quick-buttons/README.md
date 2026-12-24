# Quick buttons

One press for the things you ask a lot.

| Button | What it asks Claude |
| --- | --- |
| Test and save | Run the tests, fix what fails, then save to GitHub on this chat's branch. It never merges or publishes. |
| What's next? | One recommendation, with the reason. Claude waits for your answer. |
| Where are we? | A numbered status: done, left, and what it needs from you |
| Fix it | Find the real cause of the last problem, fix it and check it |
| Keep going | Finish the plan and stop only for a decision |

The row is hidden while Claude works.

## Change the buttons

- `/quick` lists them, and `/quick 2` or `/quick fix it` presses one.
- `/quick add Tidy up: Remove files nothing uses, and list them first.` adds one.
- `/quick remove 3` takes one away, and `/quick reset` brings the five back.

A button you add is kept on that computer. A cloud chat forgets it when the chat ends, so to have a button everywhere, change [`buttons.json`](buttons.json).

## What it costs

The same as typing the message yourself.

## Turn it on

```
/plugin marketplace update sidg1013-plugins
/plugin install quick-buttons@sidg1013-plugins
```

Pick the user scope so it loads in every chat. The buttons show in the desktop app, the terminal and VS Code. On an iPad, a phone or the web there are no buttons, so type the command instead.
