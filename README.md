# Sagini

Sagini is an AI-powered lesson plan generator designed for Kenyan educators.
It focuses on CBC alignment, localized examples, and ready-to-use classroom
plans that reduce teacher workload.

## Files

- `sagini_prompt.md`: Prompt template with CBC-aligned instructions and the
  required Markdown table structure.
- `example_lesson_plan.md`: Example output using a Kenyan classroom scenario.
- `design/ui-ux-spec.md`: UI/UX specification for web and Android apps.
- `design/tokens.json`: Design tokens for colors, typography, and spacing.
- `design/components.md`: Component definitions for consistent UI.
- `webapp/`: Static HTML/CSS prototype screens matching the UI references.
  - `webapp/app.js`: Interactivity, analytics, and API sync logic.
  - `webapp/data/cbc-templates.json`: CBC-aligned templates used by the UI.
  - `webapp/data/library.json`: Seed content library with citations.
  - `webapp/manifest.json` + `webapp/sw.js`: PWA scaffolding for hybrid use.
  - `webapp/assets/icon.svg` + PNGs: App icons for install prompts.
- `server/`: Node.js API for authentication, plan sync, analytics, and feedback.

## Usage

Replace the input parameters in `sagini_prompt.md` with the teacher's Grade,
Subject, Topic, Sub-topic, and Criteria. Provide the prompt to an LLM. The
response should be a single Markdown table ready for printing or copying into a
lesson plan document.

## Code With Featherless AI

Run the project-local Aider launcher from PowerShell:

```powershell
.\start-featherless.ps1
```

The launcher securely prompts for your Featherless API key and starts Aider
with `Qwen/Qwen3-Coder-30B-A3B-Instruct`. The key is kept only in the process
environment and is not saved in the repository.

To use another Featherless model:

```powershell
.\start-featherless.ps1 -Model "Qwen/Qwen2.5-Coder-32B-Instruct"
```

To preview the UI/UX, open the files in `webapp/` in a browser:

- `webapp/index.html` (Home)
- `webapp/login.html` (Sign in)
- `webapp/signup.html` (Sign up)
- `webapp/profile.html` (User Profile)
- `webapp/lesson-plan.html` (Lesson Plan)
- `webapp/recents.html` (Recents)
- `webapp/notifications.html` (Notifications)
- `webapp/settings.html` (Settings)
- `webapp/agent.html` (Agent Studio)
- `webapp/admin.html` (Admin Console)
- `webapp/library.html` (Content Library)

The web prototype includes a PWA-ready manifest and service worker so it can be
packaged in a hybrid container (Android WebView) or installed as a standalone
app during demos.

## API Server

Run the backend to enable authentication, plan sync, analytics, feedback, and
content management:

```bash
cd server
npm install
npm start
```

Open the web app at `http://localhost:3001/index.html` for same-origin API
calls, or use file preview and set the API base URL in Settings.

### Admin + Agent Access

- Admin emails: set `SAGINI_ADMIN_EMAILS` (comma-separated) before running the server.
- Agent emails: set `SAGINI_AGENT_EMAILS` (comma-separated) before running the server.
- Default admin (if not overridden): `admin@sagini.com`

### Advanced Capabilities

- Template review workflow (threaded comments, approvals, rollback diff).
- Content library with citations, review pipeline, and rollback.
- Analytics dashboard with daily activity trends and top subjects.
- Admin audit log for key actions (users, templates, library).
- Audit export (CSV/JSON), inline diff view, and agent replies.

If you want, I can add a lightweight E2E test script next (API health + plan
creation + feedback submission).
