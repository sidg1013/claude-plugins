# Model picker

Sends easy messages to a cheaper model and leaves everything else on the model you picked.

| Your message | Who answers |
| --- | --- |
| One plain fact, where a wrong answer would be easy to notice: "which branch am I on?" | Haiku |
| A small, clear chore: "make the title blue" | Sonnet |
| Everything else, and anything it isn't sure about | The model you picked |

Building, planning, finding a bug, writing for other people, money, security, private information, deleting, publishing and merging always stay on your model.

## Use

Nothing to press. When a cheaper model answered, a row says so: **Haiku answered that: a quick look-up.** Press **Redo on the best** if the answer looks wrong.

- `/picker best` keeps your next message on your model.
- `/picker off` stops it, and `/picker on` starts it again.

## When it leaves the model alone

- **In a longer chat.** Each model has to read the chat for itself the first time, and past a certain length that costs more than the cheaper answer saves. So it switches at the start of a chat, in a short one, or after a pause, and never above 60,000 tokens (**longestChat** in the settings).
- **For a message over 500 characters**, one with a picture, or one that Prompt Master rewrites.
- **When a job drags on.** After 6 steps on Haiku or 25 on Sonnet, your model takes over.
- **When the cheaper model can't be reached.** Your model answers instead.

## What it costs

One tiny Haiku request to sort a message, only where a switch could pay off.

## Turn it on

```
/plugin marketplace update sidg1013-plugins
/plugin install model-picker@sidg1013-plugins
```

Pick the user scope so it loads in every chat. The buttons show in the desktop app, the terminal and VS Code. On an iPad, a phone or the web there are no buttons, so type the command instead.
