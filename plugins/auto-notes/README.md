# Auto notes

Keeps a short note of what each chat got done, in the project's `notes` folder.

## Use

Nothing to press. Five minutes after Claude's work stops, the note is written with three parts: **Done**, **Still to do** and **Files changed**. If the chat goes on, the same note is brought up to date.

- `/notes` writes it right now.
- `/notes off` stops the automatic ones, and `/notes on` starts them again.

Each chat has a file of its own, like `notes/2026-12-24-fix-the-sign-up-button-1234.md`, so two chats never overwrite each other. A chat that changed no files gets no note.

## Where it is saved

- **On your own computer** it is a file in the project. It goes to GitHub the next time Claude saves the project.
- **In a cloud chat** the files don't last, so the note is also saved to that chat's own `claude/…` branch, and joins the project when you merge that branch. It is never saved to main. It is only saved when Claude's own work on the branch is saved already; otherwise the file waits for Claude's next save. A save starts the project's automatic checks on that branch again. To switch this off, turn off **saveToGitHub** in the plugin's settings.

## What it costs

One small Sonnet request for each note or update. Closing a chat within the five minutes leaves a shorter note that lists the changes, and asks no model.

## Good to know

- Sonnet is told to leave out names, e-mail and home addresses, phone numbers, passwords, money and health matters, and anything that tells who a child is. Keys it recognizes are masked. In a public project anyone can read the notes, so look one over now and then.
- If a website serves the whole project folder, change **folder** in the plugin's settings to one that isn't served.
- It needs a project that is kept in git.

## Turn it on

```
/plugin marketplace update sidg1013-plugins
/plugin install auto-notes@sidg1013-plugins
```

Pick the user scope so it loads in every chat. The buttons show in the desktop app, the terminal and VS Code. On an iPad, a phone or the web there are no buttons, so type the command instead.
