# 013 Email delivery settings

Administrators can configure SMTP or development Mailpit in the app, reset to environment settings, and test the connection without sending a message. Store settings and the latest test result in SQLite. Activate settings at startup. Display outbox counts and retry timing without exposing recipients or message contents.

The outbox shows ready, sending, deferred, retrying and recoverable lease counts plus oldest queued and next retry times. Test connection verifies SMTP without sending mail. Display the saved test timestamp and status in the form.
