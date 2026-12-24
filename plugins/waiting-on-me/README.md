# Waiting on me

A one-line strip above the prompt box that says which of your other chats need your answer.

## Use

- **Strip:** `2 chats need you` with their names. Press **Show** to open the list, then a chat's name to go to it. **Done** hides a chat until it asks for something new.
- **Command:** `/waiting` prints the list with links. `/waiting all` adds the old ones, and `/waiting done 2` puts number 2 away.

The strip is only there when something waits. It looks again after each answer and every three minutes.

## What it costs

Nothing. No model is asked.

## Good to know

- **In a cloud chat** it reads your account's list of Claude Code chats, so it covers all your cloud chats.
- **On your own computer** that list can't be reached, so it only knows the chats on that computer that ended on a question or are waiting for your OK.
- Chats that have waited more than 14 days are left off the strip. Change **maxDays** in the plugin's settings.
- In a cloud chat, **Done** is remembered for that chat only. A new cloud chat starts with the full list.

## Turn it on

```
/plugin marketplace update sidg1013-plugins
/plugin install waiting-on-me@sidg1013-plugins
```

Pick the user scope so it loads in every chat. The buttons show in the desktop app, the terminal and VS Code. On an iPad, a phone or the web there are no buttons, so type the command instead.
