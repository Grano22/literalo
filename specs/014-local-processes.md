# 014 Local server lifecycle

Provide a repeatable Taskfile command that builds and atomically copies the executable to the sibling literalo-shared directory, then starts or replaces its server. Keep one managed development server and switch to the new process on repeated launches. Identify the listener before stopping it and refuse to evict unrelated processes.

The shared directory also contains pinned Compose services and private settings with generated PostgreSQL and S3 credentials. PostgreSQL, RustFS, and Mailpit use dedicated loopback ports and persistent volumes. Shared Literalo reads its local Mailpit configuration and sync settings. Existing shared configuration files are preserved on deployment.

Verified the shared copy and restart, development switch, unrelated-listener protection, and the shared Compose startup and notification delivery. The original application listeners and all temporary application listeners were stopped.

Starting or stopping the shared instance also stops copies of the shared executable that were started by hand on another port. Processes are matched by executable path. Verified with a temporary shared directory while an unrelated instance kept running.

Running `task` lists the commands. `task shared` (also `deploy:shared`) performs the full setup and deployment. `task shared:quick` builds, copies and restarts without checks or Docker, and requires an existing shared directory.
