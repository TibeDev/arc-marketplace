<p align="center">
  <img src="icon.svg" alt="Discord Agents icon" width="72">
</p>

<h1 align="center">Discord Agents</h1>

<p align="center">Turn Discord server channels into Arc Agents chats with two-way sync.</p>

Discord Agents links a Discord server to Arc. Each linked text channel under the bot-managed **Arc Chats** category maps to one Arc Agents chat, so messages, replies, titles, approvals, and deletions stay in sync.

## What you get

- **Two-way chat sync.** Talk to an Arc chat from its Discord channel and see desktop replies mirrored back.
- **Server channel mapping.** Arc creates and manages the **Arc Chats** category and one channel per linked chat.
- **Slash commands.** Use `/new [title]` in any channel of the linked server to create a chat and channel, plus `/status`, `/stop`, `/clear`, and `/unpair` in mapped channels.
- **Permissions in Discord.** Chats use Supervised mode, and tool approval requests appear in Discord before tools run. Questions still open in Arc.
- **Local relay.** Arc can start and stop the bundled relay, or connect to an HTTPS remote relay. Auto-start is optional.

## Install

Open **Plugins → Marketplace** in Arc, select **Discord Agents**, and confirm the install. Arc verifies each file's size and SHA-256 checksum before writing it.

## Setup

Open the **Discord Agents** panel from Plugins and follow its three steps.

1. **Create your Discord bot.** In the Discord Developer Portal, create an application, open **Bot**, reset and copy the token, and paste it into Arc. Enable **Message Content Intent**. Under **Installation**, enable **Guild Install** with the `applications.commands` and `bot` scopes. The bot also needs **Manage Channels** and **Manage Messages** permissions for server sync.
2. **Start the relay.** The local relay listens at `http://127.0.0.1:8787` by default. It requires **Node.js 22 or newer**. You can also point Arc at an HTTPS remote relay in Settings and choose whether Arc starts the local relay at launch.
3. **Pair your server.** Start pairing in Arc, add the bot to a server you manage, and send the shown `/pair code:...` command in any channel where the bot can read and send messages. Arc then links the server and creates **Arc Chats**.

## Important behavior

- Direct messages to the bot are not used.
- Deleting a mapped Discord channel deletes its Arc chat.
- Secret bot and pairing tokens are saved in the OS credential store when available; otherwise the bot token is kept only for the current Arc session. The relay log redacts the bot token.
- An Agents provider must be installed and logged in to Arc before Discord can create chats.

## Docs

- [Arc Plugin API](https://github.com/TibeDev/arc-editor/blob/main/PLUGIN_API.md)
- [Arc Marketplace](../../README.md)
