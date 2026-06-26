---
name: scu-agent-coremail
description: "将学生邮箱通过 SMTP+IMAP 接入 Agent，让 Agent 能以用户身份收发邮件、查询收件箱、搜索归档。仅需用户提供邮箱地址和客户端专用密码，自动查找学校邮件系统配置。当用户提到配置学生邮箱、用学生邮箱发信收信、对接学校邮箱时使用。触发词：学生邮箱、学校邮箱、edu邮箱、配置邮箱、发邮件、查邮件、SMTP、IMAP、客户端专用密码。"
---

# SCU Agent Coremail — 学生邮箱接入 Skill

将用户的学生邮箱（Coremail / 其他学校邮件系统）通过 SMTP+IMAP 接入 Agent，
让 Agent 能以用户身份收发邮件、查询收件箱、搜索归档。

## 触发条件

当用户提到以下意图时激活：

- 配置/接入学生邮箱
- 想用学生邮箱发邮件、查邮件
- 想对接学校邮箱系统
- "我有个学校邮箱想让你用"

**不要**在与学生邮箱无关的对话中触发（如日常闲聊、QQ 邮箱操作等）。

---

## 前置能力

- Node.js（已安装 `nodemailer`、`node-imap`、`mailparser`）
- 依赖安装在 skill 目录下或全局可用

---

## 引导配置流程

当用户首次要求接入学生邮箱时，按以下步骤操作：

### 第 1 步：获取用户信息

向用户询问**两样东西**：

```
1. 你的学生邮箱地址是什么？
2. 客户端专用密码是什么？
```

> 提示用户获取专用密码的位置：
> **登录学校邮箱网页端 → 设置 → 安全设置 → 客户端专用密码 → 生成一个新的专用密码**
> 
> 注意：这不是邮箱登录密码，而是专门给邮件客户端用的授权码。

### 第 2 步：自动查找 SMTP/IMAP 配置

从邮箱域名提取学校标识（如 `username@xxx.edu.cn` → 域名 `xxx.edu.cn`），
**web_search** 查询 SMTP/IMAP 服务器信息。

搜索关键词示例：

```
{school_domain} SMTP IMAP 设置
{学校名} 学生邮箱 客户端设置
```

从搜索结果中提取：

| 参数 | 示例 |
|------|------|
| SMTP 服务器 | `smtp.xxx.edu.cn` |
| SMTP 端口 | 465（SSL）或 25 |
| IMAP 服务器 | `imap.xxx.edu.cn` |
| IMAP 端口 | 993（SSL）或 143 |
| 证书校验 | 多数 Coremail 需关闭（`rejectUnauthorized: false`） |

如果搜索引擎找不到，尝试直接访问 `mail.{school_domain}` 或 `{school_domain}/coremail/help/` 等帮助页面。

### 第 3 步：写入配置

将获取到的信息写入 skill 目录下的 `config.json`：

```json
{
  "user": "用户的完整邮箱地址",
  "password": "客户端专用密码",
  "smtpHost": "上一步查到的 SMTP 服务器",
  "smtpPort": 465,
  "imapHost": "上一步查到的 IMAP 服务器",
  "imapPort": 993,
  "servername": "邮箱域名（证书校验用）",
  "rejectUnauthorized": false
}
```

### 第 4 步：验证连接

运行：

```
node <skill_dir>/mail-tool.js verify
```

如果 SMTP 和 IMAP 均通过 → 配置完成。
如果失败：

| 错误 | 常见原因 | 处理 |
|------|---------|------|
| 连接超时 | 代理拦截 | 解析 IP 用直连 IP 替换 host，或关闭代理 |
| 认证失败 | 专用密码错误/未开启客户端访问 | 重新生成专用密码，确认安全设置已开启 SMTP/IMAP |
| 证书错误 | Coremail 证书不匹配 | 保持 `rejectUnauthorized: false` |

### 第 5 步：通知用户

配置成功后通知用户：

> 你的学生邮箱已接入，现在我可以帮你：
> - 以你的身份发邮件
> - 查收收件箱
> - 搜索历史邮件
>
> 你想做什么？

---

## 使用方式

### 基本原则

**默认不使用任何预置模板。** 用户要发什么内容，就直接问用户，按用户的原话发送。
只有用户主动要求使用模板时，才调取模板系统。

### 发信

工具调用：

```
node <skill_dir>/mail-tool.js send "收件人邮箱" "主题" "正文"
```

如果要发 HTML 正文或带附件，用 Node.js 模块方式：

```js
const { sendMail } = require('<skill_dir>/mail-tool.js');
await sendMail({
  to: 'xxx@example.com',
  subject: '主题',
  html: '<h1>HTML 内容</h1>',
  attachments: [{ filename: 'file.pdf', path: '/path/to/file.pdf' }]
});
```

### 查信

```
node <skill_dir>/mail-tool.js list 10               ← 最近 10 封
node <skill_dir>/mail-tool.js list 5 "Sent Items"   ← 最近 5 封已发送
node <skill_dir>/mail-tool.js search "保研"          ← 搜索关键词
node <skill_dir>/mail-tool.js read 12345             ← 按 uid 读全文
```

### 验证

```
node <skill_dir>/mail-tool.js verify
```

---

## 模板系统（可选）

用户可定义邮件模板，用于频繁发送固定格式邮件（如催导师、交作业等）。

### 查看模板

```
node <skill_dir>/mail-tool.js templates
```

### 模板文件格式

模板存储在 `templates.json` 中，格式：

```json
{
  "模板名称": {
    "to": "默认收件人（可选）",
    "subject": "邮件主题",
    "body": "邮件正文，支持换行"
  }
}
```

也可在 `.template/` 目录下放单个模板 .json 文件作为参考示例。

### 使用模板的流程

1. 用户说"用模板 XXX 发邮件"
2. 读取模板内容
3. 向用户确认收件人、主题、正文是否需要修改
4. 用户确认后发送

---

## 安全提醒

- `config.json` 包含邮箱密码，agent 应确保其不被外泄
- 客户端专用密码有有效期/可撤销，到期需用户重新生成
- 所有邮件操作均以用户身份执行，操作前需确认用户意图
