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
- Temporary Code Rooms with authenticated invitations, participant presence, and Yjs-synchronized editing

## What does not work yet
- Permanent cloud storage for personal projects
- Permanent Shared Project membership
- Chat, voice/video, and screen sharing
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

Code Rooms require the Express backend and its PostgreSQL connection to be running. Start the backend from a second terminal with `cd backend`, `npm install`, and `node server.js`; keep the Vite frontend running from the project root. The backend applies the additive room tables from `backend/rooms-schema.sql` during startup.

Rooms are authenticated, temporary sessions. Creating one sends a snapshot of the selected browser-local project to PostgreSQL for up to 24 hours. Yjs synchronizes shared edits while participants are connected. The host's edits are also saved back to that host's local project; guests do not receive permanent project membership. Ending or expiring the room removes its temporary file snapshot and Yjs documents, while leaving the host's browser-local project intact.

## Next development milestones
1. Add permanent project storage and explicit project sharing.
2. Add room chat and richer remote cursor presence.
3. Add voice/video and screen sharing in a later phase.
