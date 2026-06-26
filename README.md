# SCU Agent Coremail

> **给 Agent 的安装提示词：**
> ```
> 请安装这个学生邮箱技能：https://github.com/chaolan2019/SCU-Agent-Coremail-Skill
> 我的学生邮箱是 xxx@xxx.edu.cn，客户端专用密码是 xxxx
> ```
> 直接把上面的链接和你的邮箱信息发给 Agent，它会自动完成安装和配置。

---

将学生邮箱通过 SMTP+IMAP 接入 Agent，让 Agent 能以用户身份收发邮件、查询收件箱、搜索归档。

仅需用户提供 **邮箱地址** 和 **客户端专用密码**，自动搜索对应学校的邮件服务器配置。

---

## 工作原理

```
用户 → 提供邮箱地址 + 客户端专用密码
                        ↓
                 自动识别学校域名
                        ↓
                 网络搜索 SMTP/IMAP 配置
                        ↓
                 写入 config.json + 验证连通
                        ↓
             Agent 可收发邮件、查收件箱
```

---

## 配置方式（首次使用）

### 第 1 步：获取认证信息

向用户询问：

- **学生邮箱地址**（完整邮箱，如 `username@xxx.edu.cn`）
- **客户端专用密码**（不是登录密码！）

> 提示用户获取专用密码的位置：
> **登录学校邮箱网页端 → 设置 → 安全设置 → 客户端专用密码 → 生成一个新的专用密码**

### 第 2 步：自动配置

脚本会自动完成：

1. 从邮箱域名提取学校标识
2. 搜索找到 SMTP/IMAP 服务器地址和端口
3. 写入 `config.json`
4. 验证连接是否正常

### 第 3 步：验证

运行验证命令检查 SMTP 和 IMAP 是否都连通。

---

## 使用方式

### 发信

```bash
node mail-tool.js send "收件人@example.com" "邮件主题" "邮件正文"
```

默认使用纯文本格式。如需 HTML 正文或附件，在 Agent 脚本中调用 `sendMail()` 模块接口：

```js
const { sendMail } = require('./mail-tool.js');
await sendMail({
  to: 'xxx@example.com',
  subject: '主题',
  html: '<h1>内容</h1>',
  attachments: [{ filename: 'file.pdf', path: '/path/to/file.pdf' }]
});
```

### 查信

```bash
node mail-tool.js list 10               # 最近 10 封
node mail-tool.js list 5 "Sent Items"   # 最近 5 封已发送
node mail-tool.js search "关键词"        # 搜索邮件
node mail-tool.js read <uid>             # 按 uid 读全文
```

### 验证连通性

```bash
node mail-tool.js verify
```

### 模板管理

```bash
node mail-tool.js templates              # 列出所有模板
```

---

## 模板系统（可选）

默认不使用预设模板，用户说什么就发什么。但如果用户有频繁发送的固定格式邮件（如催导师、交作业），可以在 `templates.json` 中定义：

```json
{
  "催导师回复": {
    "to": "导师邮箱",
    "subject": "关于 XXX 的跟进",
    "body": "导师您好，\n\n之前向您请教关于 {topic} 的问题...\n\n谢谢，\n{your_name}"
  }
}
```

使用模板时，Agent 先读取模板内容，向用户确认后再发送。

---

## 文件说明

| 文件 | 用途 |
|------|------|
| `mail-tool.js` | 核心工具脚本 |
| `config.json` | 认证配置（请勿外泄） |
| `templates.json` | 用户自定义邮件模板 |
| `SKILL.md` | Agent 技能说明书 |
| `package.json` | Node.js 依赖声明 |

---

## 常见问题

### 连接超时

部分网络环境（如 Clash/V2Ray 代理）会拦截 SMTP/IMAP 端口。解决方案：

1. 用 `ping` 或 `nslookup` 解析服务器真实 IP
2. 将 `config.json` 中的 `smtpHost` / `imapHost` 改为 IP 地址
3. 设置 `servername` 为原域名（用于 TLS SNI）

### 认证失败

- 确认使用了**客户端专用密码**而非登录密码
- 部分学校需在网页端设置中开启 SMTP/IMAP 服务

### 证书错误

多数学校的 Coremail 系统使用通配证书（`*.icoremail.net`），与实际域名不匹配。`config.json` 中 `rejectUnauthorized` 保持 `false`。

---

## 安全提醒

- `config.json` 包含邮箱凭据，注意保护
- 客户端专用密码可随时在网页端撤销重新生成
- 所有邮件操作均以用户身份执行
