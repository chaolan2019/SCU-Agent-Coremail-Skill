#!/usr/bin/env node
/**
 * Student Mail Tool — SMTP + IMAP for Chinese university email (Coremail etc.)
 * Reads config from config.json in the same directory.
 *
 * Usage:
 *   node mail-tool.js send <to> <subject> <body>
 *   node mail-tool.js list [count] [folder]
 *   node mail-tool.js search <keyword>
 *   node mail-tool.js read <uid>
 *   node mail-tool.js templates          — list templates
 *   node mail-tool.js template <name>    — show a template
 *   node mail-tool.js verify             — test SMTP + IMAP connectivity
 */

const fs = require('fs');
const path = require('path');
const nodemailer = require('nodemailer');
const Imap = require('node-imap');
const { simpleParser } = require('mailparser');

// ── config ──────────────────────────────────────────────────
const SKILL_DIR = __dirname;
let config = {};
const configPath = path.join(SKILL_DIR, 'config.json');
if (fs.existsSync(configPath)) {
  try { config = JSON.parse(fs.readFileSync(configPath, 'utf8')); } catch (e) {}
}

function requireConfig() {
  if (!config.user || !config.password) {
    console.error('✗ config.json 未配置。请先在 SKILL.md 中完成设置步骤。');
    process.exit(1);
  }
}

function makeTransport() {
  requireConfig();
  return nodemailer.createTransport({
    host: config.smtpHost,
    port: config.smtpPort,
    secure: config.smtpPort === 465,
    auth: { user: config.user, pass: config.password },
    tls: {
      servername: config.servername || config.user.split('@')[1],
      rejectUnauthorized: config.rejectUnauthorized !== false
    }
  });
}

function makeImap() {
  requireConfig();
  return new Imap({
    user: config.user,
    password: config.password,
    host: config.imapHost,
    port: config.imapPort,
    tls: config.imapPort === 993,
    tlsOptions: {
      servername: config.servername || config.user.split('@')[1],
      rejectUnauthorized: config.rejectUnauthorized !== false
    }
  });
}

// ── templates ───────────────────────────────────────────────
const templatesPath = path.join(SKILL_DIR, 'templates.json');
function loadTemplates() {
  if (!fs.existsSync(templatesPath)) return {};
  try { return JSON.parse(fs.readFileSync(templatesPath, 'utf8')); } catch (e) { return {}; }
}

function showTemplates() {
  const tpl = loadTemplates();
  const keys = Object.keys(tpl);
  if (keys.length === 0) {
    console.log('(暂无模板，可在 templates.json 中添加)');
    return;
  }
  keys.forEach(k => {
    const t = tpl[k];
    console.log(`\n── ${k} ──`);
    console.log(`  收件人: ${t.to || '(未设)'}`);
    console.log(`  主题:   ${t.subject || '(未设)'}`);
    if (t.body) console.log(`  正文:\n${t.body.split('\n').map(l => '    ' + l).join('\n')}`);
  });
}

// ── send ────────────────────────────────────────────────────
async function sendMail({ to, subject, text, html, attachments }) {
  const transport = makeTransport();
  const info = await transport.sendMail({
    from: config.user, to, subject, text, html, attachments
  });
  transport.close();
  return info;
}

// ── list ────────────────────────────────────────────────────
function listMessages(boxName = 'INBOX', limit = 10) {
  return new Promise((resolve, reject) => {
    const imap = makeImap();
    const headers = [];

    imap.once('ready', () => {
      imap.openBox(boxName, false, (err, box) => {
        if (err) { reject(err); imap.end(); return; }
        const total = box.messages.total;
        if (total === 0) { resolve([]); imap.end(); return; }
        const start = Math.max(1, total - limit + 1);

        const f = imap.seq.fetch(`${start}:${total}`, {
          bodies: 'HEADER.FIELDS (FROM TO SUBJECT DATE)',
          struct: true
        });

        let pending = 0;
        f.on('message', (msg) => {
          pending++;
          const item = {};
          msg.on('body', (stream) => {
            let buf = '';
            stream.on('data', d => buf += d.toString('utf8'));
            stream.once('end', () => { item.header = buf; });
          });
          msg.once('attributes', (attrs) => { item.uid = attrs.uid; item.flags = attrs.flags; });
          msg.once('end', () => {
            headers.push(item);
            pending--;
            if (pending === 0) { resolve(headers); imap.end(); }
          });
        });
        f.once('error', (err) => { reject(err); imap.end(); });
      });
    });
    imap.once('error', (err) => reject(err));
    imap.connect();
  });
}

// ── search ──────────────────────────────────────────────────
function searchMessages(keyword, limit = 10) {
  return new Promise((resolve, reject) => {
    const imap = makeImap();
    const results = [];

    imap.once('ready', () => {
      imap.openBox('INBOX', false, (err, box) => {
        if (err) { reject(err); imap.end(); return; }
        imap.search([['OR', ['SUBJECT', keyword], ['FROM', keyword]]], (err2, uids) => {
          if (err2) { reject(err2); imap.end(); return; }
          if (!uids || uids.length === 0) { resolve([]); imap.end(); return; }

          const slice = uids.slice(-limit);
          const f = imap.fetch(slice, { bodies: 'HEADER.FIELDS (FROM TO SUBJECT DATE)' });
          let pending = slice.length;
          f.on('message', (msg) => {
            let buf = '';
            const item = {};
            msg.on('body', (stream) => { stream.on('data', d => buf += d.toString('utf8')); stream.once('end', () => { item.header = buf; }); });
            msg.once('attributes', (attrs) => { item.uid = attrs.uid; });
            msg.once('end', () => { results.push(item); pending--; if (pending === 0) { resolve(results); imap.end(); } });
          });
          f.once('error', (err3) => { reject(err3); imap.end(); });
        });
      });
    });
    imap.once('error', (err) => reject(err));
    imap.connect();
  });
}

// ── read full ───────────────────────────────────────────────
function readMessage(uid) {
  return new Promise((resolve, reject) => {
    const imap = makeImap();
    imap.once('ready', () => {
      imap.openBox('INBOX', false, (err) => {
        if (err) { reject(err); imap.end(); return; }
        const f = imap.fetch(uid, { bodies: '' });
        let raw = '';
        f.on('message', (msg) => {
          msg.on('body', (stream) => { stream.on('data', d => raw += d.toString('utf8')); });
          msg.once('end', async () => {
            try {
              const parsed = await simpleParser(raw);
              resolve({
                from: parsed.from?.text || '',
                to: parsed.to?.text || '',
                subject: parsed.subject || '',
                date: parsed.date?.toISOString() || '',
                text: parsed.text || '',
                html: parsed.html || '',
                attachments: parsed.attachments?.map(a => ({ filename: a.filename, contentType: a.contentType, size: a.size }))
              });
            } catch (e) { reject(e); }
            imap.end();
          });
        });
        f.once('error', (err2) => { reject(err2); imap.end(); });
      });
    });
    imap.once('error', (err) => reject(err));
    imap.connect();
  });
}

// ── verify ──────────────────────────────────────────────────
async function verifyConnection() {
  requireConfig();
  console.log('测试 SMTP 连接...');
  try {
    const transport = makeTransport();
    await transport.verify();
    console.log('  ✓ SMTP 连接成功');
    transport.close();
  } catch (e) {
    console.log('  ✗ SMTP 失败:', e.message);
  }

  console.log('测试 IMAP 连接...');
  try {
    const imap = makeImap();
    await new Promise((resolve, reject) => {
      imap.once('ready', resolve);
      imap.once('error', reject);
      imap.connect();
    });
    console.log('  ✓ IMAP 连接成功');
    imap.end();
  } catch (e) {
    console.log('  ✗ IMAP 失败:', e.message);
  }
}

// ── CLI ─────────────────────────────────────────────────────
async function main() {
  const action = process.argv[2];

  if (!action) {
    console.log('用法:');
    console.log('  node mail-tool.js send <收件人> <主题> <正文>');
    console.log('  node mail-tool.js list [数量=10] [文件夹=INBOX]');
    console.log('  node mail-tool.js search <关键词>');
    console.log('  node mail-tool.js read <uid>');
    console.log('  node mail-tool.js templates');
    console.log('  node mail-tool.js verify');
    return;
  }

  if (action === 'send') {
    await sendMail({
      to: process.argv[3],
      subject: process.argv[4] || '(无主题)',
      text: process.argv[5] || '(空)'
    });
    console.log('OK');
  } else if (action === 'list') {
    const limit = parseInt(process.argv[3]) || 10;
    const box = process.argv[4] || 'INBOX';
    const msgs = await listMessages(box, limit);
    msgs.forEach((m, i) => {
      console.log(`\n── [${i + 1}] uid=${m.uid} ──`);
      console.log(m.header?.trim() || '(无头信息)');
    });
    if (msgs.length === 0) console.log('(空)');
  } else if (action === 'search') {
    const kw = process.argv[3];
    if (!kw) { console.log('请输入关键词'); return; }
    const msgs = await searchMessages(kw);
    msgs.forEach((m, i) => {
      console.log(`\n── [${i + 1}] uid=${m.uid} ──`);
      console.log(m.header?.trim() || '(无头信息)');
    });
    if (msgs.length === 0) console.log('(无匹配)');
  } else if (action === 'read') {
    const uid = parseInt(process.argv[3]);
    if (!uid) { console.log('请输入 uid'); return; }
    const msg = await readMessage(uid);
    console.log(`From:    ${msg.from}`);
    console.log(`To:      ${msg.to}`);
    console.log(`Subject: ${msg.subject}`);
    console.log(`Date:    ${msg.date}`);
    console.log(`\n--- 正文 ---\n${msg.text || '(无文本内容)'}`);
    if (msg.attachments?.length) {
      console.log(`\n--- 附件 (${msg.attachments.length}) ---`);
      msg.attachments.forEach(a => console.log(`  ${a.filename} (${a.contentType}, ${Math.round(a.size/1024)}KB)`));
    }
  } else if (action === 'templates') {
    showTemplates();
  } else if (action === 'verify') {
    await verifyConnection();
  } else {
    console.log('未知操作:', action);
  }
}

main().catch(e => console.error('Error:', e.message));
