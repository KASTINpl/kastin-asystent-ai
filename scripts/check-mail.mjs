import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { ImapFlow } from "imapflow";
import nodemailer from "nodemailer";
import { simpleParser } from "mailparser";
import { pollMailbox } from "../service/mail.mjs";
const dir = await mkdtemp(join(tmpdir(), "kastin-mail-test-")),
  bot = "bot@demo.example",
  visitor = "visitor@demo.example";
const env = {
  KASTIN_MAIL_PROJECT: "studio",
  KASTIN_MAIL_ADDRESS: bot,
  KASTIN_MAIL_USER: "bot",
  KASTIN_MAIL_PASSWORD: "pass",
  KASTIN_MAIL_SENDERS: visitor,
  KASTIN_MAIL_LOCAL_TEST: "1",
  KASTIN_IMAP_HOST: "127.0.0.1",
  KASTIN_SMTP_HOST: "127.0.0.1",
  KASTIN_DB: join(dir, "test.sqlite"),
  KASTIN_IMAP_PORT: process.env.TEST_IMAP_PORT || 3143,
  KASTIN_SMTP_PORT: process.env.TEST_SMTP_PORT || 3025,
};
const imap = new ImapFlow({
  host: "127.0.0.1",
  port: Number(env.KASTIN_IMAP_PORT),
  auth: { user: "visitor", pass: "pass" },
  secure: false,
  doSTARTTLS: false,
  logger: false,
});
const smtp = nodemailer.createTransport({
  host: "127.0.0.1",
  port: Number(env.KASTIN_SMTP_PORT),
  auth: { user: "visitor", pass: "pass" },
  ignoreTLS: true,
});
try {
  const id = "<" + randomUUID() + "@demo.example>";
  await smtp.sendMail({
    from: visitor,
    to: bot,
    subject: "Saturday classes",
    text: "What is the price?",
    messageId: id,
  });
  assert.equal((await pollMailbox(env)).sent, 1);
  assert.equal((await pollMailbox(env)).sent, 0);
  await imap.connect();
  await imap.mailboxOpen("INBOX");
  const matches = await imap.search(
    { header: { "In-Reply-To": id } },
    { uid: true },
  );
  assert.equal(matches.length, 1);
  const msg = await imap.fetchOne(matches[0], { source: true }, { uid: true }),
    reply = await simpleParser(msg.source);
  assert.match(reply.text, /Wheel basics · Saturday 10:00 · EUR 45/);
  assert.equal(reply.inReplyTo, id);
  console.log(
    "Passed: local SMTP, IMAP pickup, threaded reply and duplicate check.",
  );
} finally {
  smtp.close();
  if (imap.usable) await imap.logout();
  else imap.close();
  await rm(dir, { recursive: true, force: true });
}
