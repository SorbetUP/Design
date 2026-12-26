<p align="center">
  <img src="public/pwa-192.png" width="88" height="88" alt="">
</p>

<h1 align="center">Design</h1>

<p align="center"><strong>An interface design canvas for people and their coding agents.</strong></p>

<p align="center">
  <a href="https://sorbetup.github.io/Design/">Try it online</a> ·
  <a href="#quickstart">Quickstart</a> ·
  <a href="#work-with-agents">Agents</a> ·
  <a href="examples">Examples</a> ·
  <a href="skills/open-pencil/SKILL.md">Agent skill</a> ·
  <a href="CONTRIBUTING.md">Contributing</a> ·
  <a href="LICENSE">MIT</a>
</p>

Design lets you lay out screens, reuse components and colors, link the screens together and test the result like a real app. An agent works on the same canvas through MCP, with the components and variables you already made. Projects stay in your browser and save as `.fig` files.

![The editor showing a solar system app: the orbit view and a planet page, each in desktop and mobile sizes](docs/images/editor.png)

_One project, two screen sizes. The [solar system example](examples/orrery.fig) was drawn by an agent through MCP._

## Quickstart

Use it [in the browser](https://sorbetup.github.io/Design/), or run it locally with [Bun](https://bun.sh) 1.3 or later.

```bash
git clone https://github.com/SorbetUP/Design.git
cd Design
bun install
bun run build:packages
bun run dev
```

The app opens at [localhost:1420](http://localhost:1420). Keep the terminal open while you work.

**Try a working prototype.** Open [localhost:1420/editor](http://localhost:1420/editor), press Cmd+O (Ctrl+O on Windows and Linux) and pick `examples/orrery.fig`. Switch to **Develop** to click through it.

## From a screen to a prototype

| Task             | In the app                                                                               |
| ---------------- | ---------------------------------------------------------------------------------------- |
| Build a screen   | Draw frames, shapes and text, and arrange them with auto layout and constraints.         |
| Reuse            | Turn a block into a component. Keep colors and spacing in variables.                     |
| Link screens     | Declare screens and click interactions in the properties panel.                          |
| Test and present | Play the prototype, resize it, go fullscreen, or download it as a single HTML file.      |

## Work with agents

With the app running and a project open, connect an MCP client. With Claude Code:

```bash
claude mcp add design -- bun run --cwd /path/to/Design mcp
```

The agent gets a compact set of tools to save context. It can read the components and variables of the project, render new screens with them and edit what it created. Add `--all` after `mcp` for every tool.

The online version cannot be driven by a local agent: run the app locally for that.

## Project status

Early and personal. Agents cannot declare screens and interactions yet, so link them yourself. See the [changelog](CHANGELOG.md) for what changed, the [architecture notes](AGENTS.md) for how the code is organized, and [CONTRIBUTING](CONTRIBUTING.md) for checks and tests.

## License

[MIT](LICENSE). Design is built on [OpenPencil](https://github.com/open-pencil/open-pencil) by Danila Poyarkov and its contributors.
