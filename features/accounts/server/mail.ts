import type { Database } from "bun:sqlite";
import { Queue, Worker } from "bunqueue/client";
import { envMail, smtpTransport, type MailConfig } from "./mail-settings";
import { renderMail, type MailKind } from "./templates";

type Job = { id: string; lease: string };
type Message = {
  id: string;
  kind: MailKind;
  recipient: string;
  name: string;
  url: string | null;
  attempts: number;
};

export function mailOutbox(db: Database, config: MailConfig = envMail()) {
  const dev = config.mode === "mailpit";
  const enabled = config.mode !== "off";
  const transport = smtpTransport(config);
  const SMTP_FROM = config.mode === "smtp" ? config.from : undefined;
  db.exec(`
 CREATE TABLE IF NOT EXISTS email_outbox(
 id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
 kind TEXT NOT NULL,recipient TEXT NOT NULL,name TEXT NOT NULL,url TEXT,
 attempts INTEGER NOT NULL DEFAULT 0,due INTEGER NOT NULL DEFAULT (unixepoch()),lease TEXT);
 CREATE INDEX IF NOT EXISTS email_due ON email_outbox(due);
 CREATE TRIGGER IF NOT EXISTS account_created AFTER INSERT ON user
 WHEN NEW.email NOT LIKE '%@literalo.invalid'
 BEGIN
 INSERT INTO email_outbox(kind,recipient,name) VALUES ('created',NEW.email,NEW.name);
 END;
 CREATE TRIGGER IF NOT EXISTS password_updated AFTER UPDATE OF password ON account
 WHEN NEW.providerId='credential' AND OLD.password IS NOT NEW.password
 BEGIN
 INSERT INTO email_outbox(kind,recipient,name)
 SELECT 'updated',email,name FROM user WHERE id=NEW.userId AND email NOT LIKE '%@literalo.invalid';
 END;
 CREATE TRIGGER IF NOT EXISTS password_added AFTER INSERT ON account
 WHEN NEW.providerId='credential' AND NEW.password IS NOT NULL
 BEGIN
 INSERT INTO email_outbox(kind,recipient,name)
 SELECT 'updated',email,name FROM user WHERE id=NEW.userId AND emailVerified=1 AND email NOT LIKE '%@literalo.invalid';
 END;`);
  if (
    !db
      .query(
        "SELECT 1 FROM pragma_table_info('email_outbox') WHERE name='queued_at'",
      )
      .get()
  )
    db.exec("ALTER TABLE email_outbox ADD COLUMN queued_at INTEGER");
  db.exec(`CREATE TRIGGER IF NOT EXISTS email_queued_at AFTER INSERT ON email_outbox
    WHEN NEW.queued_at IS NULL BEGIN
      UPDATE email_outbox SET queued_at=unixepoch() WHERE id=NEW.id;
    END`);
  function enqueue(
    kind: "verify" | "reset",
    user: { email: string; name: string },
    url: string,
  ) {
    if (!enabled || user.email.endsWith("@literalo.invalid")) return;
    db.query(
      "INSERT INTO email_outbox(kind,recipient,name,url) VALUES(?,?,?,?)",
    ).run(kind, user.email, user.name, url);
  }
  if (enabled) {
    // SQLite is authoritative. Bunqueue only wakes workers, so lost jobs are recoverable.
    const queue = new Queue<Job>("email", { embedded: true });
    // Lease before scheduling, bounding pending jobs even during an SMTP outage.
    // The next process reclaims expired leases after a crash.
    const claim = db.query<Job, [string]>(`
      UPDATE email_outbox SET lease=?, due=unixepoch()+120,attempts=attempts+1
      WHERE id IN (
        SELECT id FROM email_outbox WHERE due<=unixepoch() ORDER BY due,rowid
        LIMIT (SELECT max(0,3-count(*)) FROM email_outbox WHERE lease IS NOT NULL AND due>unixepoch())
      ) RETURNING id,lease
    `);
    const read = db.query<Message, [string, string]>(
      "SELECT * FROM email_outbox WHERE id=? AND lease=?",
    );
    new Worker<Job>(
      "email",
      async ({ data: { id, lease } }) => {
        const m = read.get(id, lease);
        if (!m) return;
        try {
          const sent = await transport.sendMail({
            from: dev ? "Literalo <dev@literalo.test>" : SMTP_FROM,
            to: { address: m.recipient, name: "" },
            messageId: "<" + m.id + "@literalo.local>",
            ...renderMail(m.kind, m.name, m.url),
          });
          if (!sent.accepted.length) throw Error("Recipient refused");
          db.query("DELETE FROM email_outbox WHERE id=? AND lease=?").run(
            id,
            lease,
          );
        } catch {
          const delay =
            Math.min(3600, 2 ** Math.min(m.attempts, 12)) +
            Math.floor(Math.random() * 4);
          db.query(
            "UPDATE email_outbox SET lease=NULL,due=unixepoch()+? WHERE id=? AND lease=?",
          ).run(delay, id, lease);
          console.warn("Mail delivery deferred", id, m.attempts);
        }
      },
      { embedded: true, concurrency: 3 },
    );
    setInterval(async () => {
      try {
        for (const job of claim.all(crypto.randomUUID()))
          await queue.add("send", job, {
            removeOnComplete: true,
            removeOnFail: true,
          });
      } catch {
        console.warn("Email worker scheduling deferred");
      }
    }, 1000);
  }
  return { enabled, enqueue };
}
