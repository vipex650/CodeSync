# CodeSync Starter (Beginner Edition)

CodeSync is a React + Vite coding workspace with an Express and PostgreSQL authentication backend.

## What works now
- Dark-themed coding workspace UI
- Monaco code editor with HTML, CSS and JavaScript starter files
- Run button that combines files into a sandboxed iframe preview
- Add a new HTML/CSS/JS file
- Save the current files and project name in this browser's localStorage
- Download a simple text export of your project
- JWT-backed registration, login, session restoration, and logout
- Temporary Code Rooms with authenticated invitations, participant presence, Yjs-synchronized editing, room chat, and audio/video calls

## What does not work yet
- Permanent cloud storage for personal projects
- Permanent Shared Project membership
- Screen sharing
- Proper ZIP export

Personal projects remain local to the browser. Code Rooms use temporary server-side project snapshots and do not convert a personal project into a cloud project.

## How to run it

1. Install Node.js LTS from https://nodejs.org/
2. Extract the ZIP.
3. Open the extracted `codesync-starter` folder in Visual Studio Code.
4. In VS Code, choose **Terminal → New Terminal**.
5. Run these commands one at a time:

   ```bash
   npm install
   npm run dev
   ```

6. Vite prints a local address, usually `http://localhost:5173/`. Hold Ctrl and click it, or copy it into your browser.
7. Edit `index.html`, `style.css`, or `script.js`, then click **Run**.

## If something goes wrong
- Confirm the VS Code terminal is inside the folder that contains `package.json`.
- Make sure Node.js is installed. Test with `node -v` and `npm -v`.
- If a dependency installation fails, check your internet connection and try `npm install` again.
- Send the terminal error text or a screenshot for help.

## Code Rooms

Code Rooms require the Express backend and a PostgreSQL database. Before starting it, create `backend/.env` (next to `backend/server.js`) by copying `backend/.env.example`, then replace the PostgreSQL placeholders with the connection details for a database you have created. Set `JWT_SECRET` to a long, private random value. Do not commit `backend/.env` or share its contents. The backend loads this exact file regardless of which directory you run the start command from, and it stops with the names of missing required settings if any are blank.

Required backend settings are `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, and `JWT_SECRET`. `PORT` is optional and defaults to `5000`. The three `RTC_TURN_*` settings are optional; configure them only if you have TURN service details.

Start the backend from a second terminal with `cd backend`, `npm install`, and `node server.js`; keep the Vite frontend running from the project root. The backend applies the additive room tables from `backend/rooms-schema.sql` during startup. Check `http://localhost:5000/api/db-test` to confirm the database connection.

Rooms are authenticated, temporary sessions. Creating one sends a snapshot of the selected browser-local project to PostgreSQL for up to 24 hours. Yjs synchronizes shared edits while participants are connected. The host's edits are also saved back to that host's local project; guests do not receive permanent project membership. Ending or expiring the room removes its temporary file snapshot and Yjs documents, while leaving the host's browser-local project intact.

Room members can use text chat and one-to-one audio/video calls. Calls use the public Google STUN service by default; networks that require TURN need a TURN service configured in the backend environment. Set `RTC_TURN_URLS` to a comma-separated list of `turn:`/`turns:` URLs and set `RTC_TURN_USERNAME` and `RTC_TURN_CREDENTIAL` to credentials issued by that service. Do not use invented values or commit credentials. The backend sends configured ICE servers only to authenticated room sockets; use short-lived TURN credentials where the TURN provider supports them.

## Next development milestones
1. Add permanent project storage and explicit project sharing.
2. Add richer remote cursor presence.
3. Add screen sharing in a later phase.
