# Security

The studio keeps AI keys and private cartoons on people's computers, so we take security problems seriously.

## Report a problem in private

**Please do not open an issue,** because everyone can read those.

1. Open [Report a vulnerability](https://github.com/zaselalk/2D-Cartoon-Studio/security/advisories/new) on GitHub. Only you and the person who looks after the project can read it.
2. If that page does not work for you, ask for a private way to talk through the [contact page](https://asela.dev/contact). Do not describe the problem there.

Tell us:

- What someone could do with it
- The steps to see it happen
- The version, which is in `package.json`, or the commit
- Your system and browser

Never send a real key or someone else's cartoon.

One person looks after this project in their own time, so we cannot promise an answer within a fixed time. We will tell you whether we can see the problem too, and when it is fixed. If you like, we will thank you by name. Please give us a fair chance to fix it before you write about it.

## Which versions get fixes

Only the newest version on the `main` branch. This is an early version, so there are no fixes for older ones.

## What the studio promises

These are the things to report if they turn out not to be true:

- Only the studio's own page can use its server. Other websites open in the same browser are refused.
- An AI key never reaches the page, a cartoon's folder or an error message, and is sent only to the service it belongs to.
- The names of cartoons and files cannot be used to read or write outside the studio's folders.
- Opening a cartoon that someone else made cannot run code or send a key anywhere.

[How the server protects itself](docs/architecture.md#17-security) has more.

## What we already know

These are choices, not faults:

- **Keys are stored as plain text** in `.cartoon-studio` in your user folder. Anyone who can use your account on the computer can read them.
- **The server has no login.** It is for one person on one computer. Do not open it to a network.
- **What you ask AI to do is sent to the service you chose.** See [AI and privacy](docs/user-guide.md#ai-and-privacy).

If a key may have been seen by someone else, delete it at the service that gave it to you first, and then tell us.
