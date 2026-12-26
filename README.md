# Literalo

Run `npm ci` and `npm start` with Node 26 and npm 12. Open the private link printed in the terminal. Keep the link private. The server listens on 127.0.0.1 port 4310 and stores its SQLite database in ~/.literalo. Override with PORT and LITERALO_HOME.

Create a project to unlock its dashboards. Enter absolute project paths one per line in Locations. To start from a project directory after building, run the installed node_modules/.bin/bun with the absolute path to server.ts from that directory.

Run `npm run check` for TypeScript and `npm test` for the Angular build and Chrome smoke test. The test needs Google Chrome and port 4397. It creates a temporary workspace and removes it on exit.

See [design](design.md) and [open decisions](to_decide.md).

## Standalone executable

With Go Task v3 installed, run the following from the repository after `npm ci`.

```sh
task create:binary
./bin/literalo
```

Copy the executable alone to another directory on a compatible machine. Run it from a registered project directory to open its portfolio. Otherwise the app starts on Projects. The executable includes Bun and the built frontend. Your workspace stays in the user data directory. Set PORT or LITERALO_HOME in the shell when needed.

Run `task test:binary` to rebuild and test a standalone copy in Chrome.

## Feature development

Start with the [specification index](specs/README.md). Record each request and acceptance criteria before implementation. Update the spec with test results and outstanding decisions when the work is complete.
