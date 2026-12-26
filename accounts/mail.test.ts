import { test, expect } from "bun:test";
import { Database } from "bun:sqlite";
import { mailOutbox } from "./mail";
import { renderMail } from "./templates";
test("templates escape HTML and preserve plain links", () => {
  for (const kind of ["created", "updated", "reset", "verify"] as const) {
    const mail = renderMail(kind, "<b>", "http://localhost/?a=1&b=2");
    expect(mail.html).not.toContain("<b>");
    expect(mail.text).toContain("a=1&b=2");
  }
});
test("account mutations and notifications commit or roll back together", () => {
  const db = new Database(":memory:");
  db.exec(
    "CREATE TABLE user(id,email,name,emailVerified);CREATE TABLE account(userId,providerId,password)",
  );
  const original = process.env;
  process.env = {};
  try {
    mailOutbox(db);
  } finally {
    process.env = original;
  }
  const rows = () =>
    db.query("SELECT kind FROM email_outbox ORDER BY rowid").all();
  db.exec(
    "BEGIN; INSERT INTO user VALUES(1,'user@example.test','User',0);ROLLBACK;",
  );
  expect(rows()).toEqual([]);
  db.exec(
    "INSERT INTO user VALUES(1,'user@example.test','User',0);INSERT INTO account VALUES(1,'credential','first');UPDATE account SET password='second'",
  );
  expect(rows()).toEqual([{ kind: "created" }, { kind: "updated" }]);
  db.close();
});
