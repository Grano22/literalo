# 014 Local server lifecycle

Provide a repeatable Taskfile command that builds and atomically copies the executable to the sibling literalo-shared directory, then starts or replaces its server. Keep one managed development server and switch to the new process on repeated launches. Identify the listener before stopping it and refuse to evict unrelated processes.

The shared directory also contains pinned Compose services and private settings with generated PostgreSQL and S3 credentials. PostgreSQL, RustFS, and Mailpit use dedicated loopback ports and persistent volumes. Shared Literalo reads its local Mailpit configuration and sync settings. Existing shared configuration files are preserved on deployment.

Verified the shared copy and restart, development switch, unrelated-listener protection, and the shared Compose startup and notification delivery. The original application listeners and all temporary application listeners were stopped.

Running `task` lists the commands. The shared deployment is plain Taskfile commands: build, stop the previous binary, copy, then run `./literalo` in the terminal with the shared settings. The previous binary is found by its executable path, so a copy started by hand on any port is stopped too. `task shared` (also `deploy:shared`) also prepares the directory and Compose services. `task shared:quick` skips checks and Docker. `scripts/local-server.mjs` only manages the background development server.
