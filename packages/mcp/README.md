# MobMark MCP

MobMark MCP connects UI feedback from an Expo or React Native app to a coding agent. It receives annotations over HTTP, stores them in a per-project folder in the user's application data directory, and exposes tools to the agent through MCP over stdio.

## MobMark packages

| Package | What it does | Do you need it? |
| --- | --- | --- |
| [@mobmark/sdk](https://www.npmjs.com/package/@mobmark/sdk) | Annotation UI inside your Expo or React Native app | Yes |
| **@mobmark/mcp** (this package) | Delivers annotations from the app to your coding agent | Optional |
| [@mobmark/cli](https://www.npmjs.com/package/@mobmark/cli) | One-command installer for the SDK and its dependencies | Optional |

```text
┌───────────────────────┐              ┌───────────────────────┐
│ Mobile app            │              │ Coding agent          │
│ MobMark SDK           │              │ MCP client            │
└───────────┬───────────┘              └───────────┬───────────┘
            │ HTTP                                 │ stdio
            ▼                                      ▼
┌───────────────────────┐              ┌───────────────────────┐
│ Local HTTP receiver   │◄─────────────┤ MobMark MCP tools     │
└───────────┬───────────┘              └───────────────────────┘
            ▼
┌───────────────────────┐
│ SQLite and screenshots│
└───────────────────────┘
```

**Requires the MobMark SDK in your app.** This server receives annotations sent by [@mobmark/sdk](https://www.npmjs.com/package/@mobmark/sdk). Install it first:

```bash
npx @mobmark/cli init --with-mcp
```

**Requirements:** Node.js 22.13 or newer. The phone and computer must be on the same trusted network.

## Quick start

### 1. Configure your MCP client

Point your MCP client at this command. When the client starts it from your app's project root, no project argument is needed:

```bash
npx -y @mobmark/mcp server
```

If your client starts MCP commands from another directory, set `--project` to the app's absolute path. MobMark stores its SQLite database and screenshots outside the repository by default. For clients that accept JSON configuration:

```json
{
  "mcpServers": {
    "mobmark": {
      "command": "npx",
      "args": ["-y", "@mobmark/mcp", "server", "--project", "/absolute/path/to/your/app"]
    }
  }
}
```

Restart the agent or reload its MCP servers. The command starts the HTTP receiver automatically; multiple agent connections can use the same receiver.

### 2. Connect the app

From the app's project root, check the running server and print its device-facing URL:

```bash
npx -y @mobmark/mcp doctor
```

If you run `doctor` from another directory, pass the same `--project` path used by the MCP client. `doctor` checks the receiver; it does not start it.

In an Expo development session, MobMark finds the server on the computer running Metro and connects by itself. If discovery is unavailable, open **MobMark → Settings → MCP**, enter the URL printed by `doctor`, and tap **Connect**. The app remembers the connection and reconnects after a reload. After you tap **Disconnect**, it waits for you to connect again.

### 3. Verify the connection

Create an annotation in the app, open **View all**, and tap **Copy all**. When connected, MobMark sends the annotation to MCP. Ask your agent to call `mobmark_get_pending`. If the request appears, the app-to-agent connection is working.

## MCP tools

These tools are available to a connected coding agent. An annotation ID identifies one request; a session ID identifies the device session that sent it.

### Find and inspect feedback

| Tool | What it returns | Input |
| --- | --- | --- |
| `mobmark_list_sessions` | Sessions that have sent annotations to this project | None |
| `mobmark_get_session` | One session and all of its annotations, including completed ones | `sessionId` |
| `mobmark_get_pending` | Up to 100 pending or acknowledged annotations, newest updates first | Optional `sessionId` to limit results to one session |
| `mobmark_get_annotation` | One annotation with its request, status, and reply thread | `annotationId` |
| `mobmark_get_screenshot` | Image content and dimensions for an attached screenshot | `annotationId`; returns an error if there is no screenshot |

Annotation queries include screenshot metadata when an image is attached. The agent loads the image bytes only by calling `mobmark_get_screenshot`.

### Respond and update status

| Tool | What it does | Input |
| --- | --- | --- |
| `mobmark_acknowledge` | Marks a request as seen and still awaiting work | `annotationId`, `revision` |
| `mobmark_reply` | Adds a message to the annotation thread without changing its status | `annotationId`, `message` |
| `mobmark_resolve` | Marks completed work as resolved; can add a summary to the thread | `annotationId`, `revision`, optional `summary` |
| `mobmark_dismiss` | Closes a request without making the requested change and records why | `annotationId`, `revision`, `reason` |

When `component.source.via` is `parent`, inspect the surrounding component to locate the control. A value of `navigation` points to the matched tab declaration. Check that declaration before changing the destination screen.

Replies, acknowledgements, and status changes appear in **View all** in the app. Resolve a request after checking the change; use a reply when you need clarification.

### Wait for new feedback

`mobmark_watch_annotations` waits for newly sent or updated annotations and returns change events. It accepts an optional `sessionId`. Start with `mobmark_get_pending` to read requests already in the queue; watching only reports changes that happen after the watch begins. The agent must call the watch tool again to keep waiting.

## Agent workflow

```text
┌──────────────┐    ┌─────────────────┐    ┌─────────────────┐
│ Read pending ├───►│ Inspect request ├───►│ Acknowledge     │
└──────────────┘    └─────────────────┘    └────────┬────────┘
                                                    ▼
┌──────────────┐    ┌─────────────────┐    ┌─────────────────┐
│ Resolve      │◄───┤ Verify the fix  │◄───┤ Apply changes   │
└──────────────┘    └─────────────────┘    └─────────────────┘
```

A request starts as `pending`. An agent can acknowledge it or close it directly. A resolved or dismissed revision stays closed. Repeating a status change returns the current request without duplicating the summary or sending another event. Editing and sending the request from the phone starts a new pending revision.

Pass the revision you inspected to each status change. If the phone sends a newer revision, the server returns a conflict. Read the updated request and verify the work again before resolving it.

1. **Find requests** — Call `mobmark_get_pending` to see work already waiting.
2. **Inspect the context** — Read the request with `mobmark_get_annotation`. If it has a screenshot, open it with `mobmark_get_screenshot`.
3. **Mark it as seen** — Call `mobmark_acknowledge` so the app shows that the agent picked it up.
4. **Make and check the change** — Edit the referenced code and verify the result.
5. **Report the outcome** — Call `mobmark_resolve` with a summary after verification. Use `mobmark_reply` if you need clarification or want to share an update.

The agent starts this flow when you ask it to work on feedback. Connecting MCP alone does not start a coding task.

## CLI reference

| Command | Purpose |
| --- | --- |
| `server` | MCP over stdio and the phone-facing HTTP server |
| `stop` | Shut down the shared HTTP receiver for this project |
| `cleanup` | Remove unreferenced screenshots older than the retention period |
| `reset` | Delete this project's MobMark database, screenshots, and local credential |
| `doctor`, `status` | Check the running server and print its phone-facing URL |
| `http` | Run only the HTTP receiver for manual process control |
| `help` | List commands and options |

Run `npx -y @mobmark/mcp help` to list every option.

Each active project needs its own port. Pass the same `--port` value to `server` and `doctor`.

The server listens on all IPv4 interfaces so a phone on your network can reach it. Use `--host 127.0.0.1` for simulator-only access. Unreferenced screenshots are removed after one hour; use `--orphan-hours 24` at startup to keep them for a day. Cleanup never removes attached screenshots or annotation history.

To clear a project's data, stop the receiver, then run `reset` with the same options you use for `server`:

```bash
npx -y @mobmark/mcp stop --project /absolute/path/to/your/app
npx -y @mobmark/mcp reset --project /absolute/path/to/your/app
```

`reset` deletes annotations, screenshots, and the agent credential; the next `server` start creates a new credential. It refuses to run while the receiver is still running.

### Where data is stored

MobMark keeps each project's data outside the repository, in a folder named after the project and a hash of its path:

| System | Location |
| --- | --- |
| macOS | `~/Library/Application Support/MobMark/` |
| Windows | `%LOCALAPPDATA%/MobMark/` |
| Linux | `$XDG_DATA_HOME/MobMark/`, or `~/.local/share/MobMark/` |

To use another location, pass `--data-dir /path/to/mobmark-data` to `server` and to every maintenance command.

### Syncing with the app

The app reconnects to a saved server address when the server becomes available again. Removing an image on the phone keeps an attachment that was already uploaded. Deleting the whole annotation removes it from the project too. **Clear after copy/send** clears the phone's copy once delivery is confirmed.

### Security

MobMark creates a device key automatically and binds it to the session. Anyone who can reach the receiver can start a new session. Use a trusted network because HTTP carries the key and feedback in clear text. Agent-only routes use an internal credential.

## License

[MIT](LICENSE)
