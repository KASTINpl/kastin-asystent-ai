import { ImapFlow } from "imapflow";
import nodemailer from "nodemailer";
import { simpleParser } from "mailparser";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import { pickTopic, formatAnswer } from "../site/answers.js";
import { styleAnswer, template } from "../site/profile.js";
import {
  findRefs,
  replySubject,
  buildReferences,
  parseReferences,
} from "../src/thread.ts";
import { sourceReader } from "./sources.mjs";
import { openStore } from "./store.mjs";
import { defaultDB } from "./server.mjs";
const address = /^[\w.+-]+@[a-z\d.-]+\.[a-z]{2,}$/i;
export async function makeReply(raw, { bot, allow, project, profile, load }) {
  if (raw.length > 65536) return null;
  const m = await simpleParser(raw, {
    skipHtmlToText: true,
    skipTextToHtml: true,
  });
  const from = m.from?.value || [],
    sender = from[0]?.address?.toLowerCase(),
    to = [m.to]
      .flat()
      .filter(Boolean)
      .flatMap((x) => x.value || [])
      .map((x) => x.address?.toLowerCase());
  if (
    !sender ||
    from.length !== 1 ||
    !address.test(sender) ||
    sender === bot ||
    !allow.includes(sender) ||
    !to.includes(bot) ||
    !m.messageId ||
    !/^<[^<>\s]{1,250}>$/.test(m.messageId)
  )
    return null;
  if (
    m.attachments.length ||
    m.headers.has("list-id") ||
    m.headers.has("precedence") ||
    m.headers.get("return-path")?.text === "<>" ||
    (m.headers.has("auto-submitted") &&
      String(m.headers.get("auto-submitted")).toLowerCase() !== "no")
  )
    return null;
  const topic = pickTopic(
    project,
    (m.subject || "") + " " + (m.text || "").split(/\r?\n/)[0],
  );
  if (!topic) return null;
  const answer = styleAnswer(
    profile,
    formatAnswer(topic, topic.answer ? null : await load(topic.source)),
  );
  const vars = { topic: topic.title, name: profile.name, answer };
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const ref =
    findRefs(m.subject)[0] ||
    [...createHash("sha256").update(m.messageId).digest().subarray(0, 6)]
      .map((n) => alphabet[n % alphabet.length])
      .join("");
  return {
    from: bot,
    to: sender,
    subject: replySubject(
      template(profile.subject, vars).replace(/[\r\n]/g, " "),
      ref,
    ),
    text: template(profile.body, vars),
    inReplyTo: m.messageId,
    references: buildReferences(
      parseReferences([m.references].flat().join(" ")),
      m.messageId,
    ),
    headers: {
      "Auto-Submitted": "auto-replied",
      "X-Auto-Response-Suppress": "All",
    },
    disableUrlAccess: true,
    disableFileAccess: true,
  };
}
export async function pollMailbox(env = process.env) {
  const bot = (env.KASTIN_MAIL_ADDRESS || "").toLowerCase(),
    allow = (env.KASTIN_MAIL_SENDERS || "")
      .toLowerCase()
      .split(",")
      .map((s) => s.trim());
  if (
    !address.test(bot) ||
    !allow.length ||
    allow.some((s) => !address.test(s))
  )
    throw Error("Set a dedicated address and explicit allowed senders");
  const dev = env.KASTIN_MAIL_LOCAL_TEST === "1",
    ih = env.KASTIN_IMAP_HOST,
    sh = env.KASTIN_SMTP_HOST;
  if (
    !ih ||
    !sh ||
    !env.KASTIN_MAIL_PASSWORD ||
    (dev && [ih, sh].some((h) => h !== "127.0.0.1"))
  )
    throw Error("Invalid mailbox settings");
  const options = {
    secure: !dev,
    auth: { user: env.KASTIN_MAIL_USER || bot, pass: env.KASTIN_MAIL_PASSWORD },
  };
  const imap = new ImapFlow({
    ...options,
    host: ih,
    port: Number(env.KASTIN_IMAP_PORT || 993),
    logger: false,
    emitLogs: false,
    doSTARTTLS: dev ? false : undefined,
    connectionTimeout: 8000,
    socketTimeout: 20000,
  });
  const smtp = nodemailer.createTransport({
    ...options,
    host: sh,
    port: Number(env.KASTIN_SMTP_PORT || 465),
    ignoreTLS: dev,
    connectionTimeout: 8000,
    socketTimeout: 15000,
  });
  const db = openStore(env.KASTIN_DB || defaultDB());
  let sent = 0,
    skipped = 0;
  try {
    const base = JSON.parse(await readFile("dist/projects.json", "utf8")),
      projects = db.publicCatalog(base),
      id = env.KASTIN_MAIL_PROJECT;
    if (!Object.hasOwn(projects, id)) throw Error("Unknown mail project");
    const config = {
      bot,
      allow,
      project: projects[id],
      profile: db.mailProfile(id),
      load: sourceReader(base, JSON.parse(env.KASTIN_SOURCE_ORIGINS || "{}"))
        .load,
    };
    db.db.exec(
      "CREATE TABLE IF NOT EXISTS mail_receipts(id TEXT PRIMARY KEY, state TEXT NOT NULL)",
    );
    await imap.connect();
    const box = await imap.mailboxOpen("INBOX");
    const unread = await imap.search({ seen: false }, { uid: true });
    for (const uid of (unread || []).slice(0, 20)) {
      const key = createHash("sha256")
        .update([ih, bot, box.uidValidity, uid].join("/"))
        .digest("hex");
      const prior = db.db
        .prepare("SELECT state FROM mail_receipts WHERE id=?")
        .get(key);
      if (prior?.state === "pending")
        throw Error("Delivery requires operator review");
      if (!prior) {
        const size = await imap.fetchOne(uid, { size: true }, { uid: true });
        if (!size) continue;
        const msg =
          size.size <= 65536 &&
          (await imap.fetchOne(uid, { source: true }, { uid: true }));
        const reply = msg && (await makeReply(msg.source, config));
        if (reply) {
          if (
            !db.db
              .prepare(
                "INSERT OR IGNORE INTO mail_receipts VALUES(?,'pending')",
              )
              .run(key).changes
          )
            continue;
          await smtp.sendMail(reply);
          db.db
            .prepare("UPDATE mail_receipts SET state='sent' WHERE id=?")
            .run(key);
          sent++;
        } else skipped++;
      }
      await imap.messageFlagsAdd(uid, ["\\Seen"], { uid: true });
    }
    return { sent, skipped };
  } finally {
    smtp.close();
    if (imap.usable) await imap.logout().catch(() => imap.close());
    else imap.close();
    db.db.close();
  }
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  process.umask(0o077);
  try {
    console.log(await pollMailbox());
  } catch {
    console.error(
      "Mailbox poll failed. Check connectivity, credentials and pending receipts.",
    );
    process.exitCode = 1;
  }
}
