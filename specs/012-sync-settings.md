# 012 In-app sync settings

Let the administrator configure a global target and project overrides in the app. Persist edits in SQLite. Keep file targets as defaults, allow resetting a scope to its file setting, and keep saved secrets out of responses. Activate configuration at server startup so an in-flight sync cycle keeps a consistent target.

Test connection uses the current form values. Store and display the latest test timestamp and both service results per scope. The PostgreSQL probe runs SELECT 1 and the S3 probe checks bucket listing access without writing objects.
