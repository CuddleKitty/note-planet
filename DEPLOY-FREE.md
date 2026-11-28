# 免费部署到云平台（不用服务器、不用域名）

目标：把「便签星球」放到免费的云平台上，拿到一个 `https://xxx.onrender.com` 的地址，**不依赖你的电脑**，朋友随时能打开。

全程只用三个免费账号：GitHub（存代码）、Neon（免费数据库）、Render（跑网站）。不用买服务器，也不用买域名。

---

## 先看整体流程

```
GitHub（放代码） → Neon（免费 Postgres 存便签） → Render（运行网站，送 onrender.com 子域名）
```

预计 20–30 分钟能完成。跟着做即可，命令都不用敲。

---

## 第一步：把项目上传到 GitHub

1. 打开 https://github.com ，点右上角 **Sign up** 注册（邮箱即可），已有账号直接登录。
2. 登录后点右上角 **+ → New repository**：
   - Repository name 填 `note-planet`
   - 选择 **Public**
   - 点 **Create repository**
3. 在新仓库页面点 **uploading an existing file**（或 Add file → Upload files）。
4. 把下面这些文件/文件夹拖进上传框（**不要上传** `data`、`tools`、`tmp`、`node_modules`）：
   - `server.js`
   - `package.json`
   - `render.yaml`
   - `public` 文件夹（整个文件夹拖进去）
5. 点 **Commit changes** 保存。

> 也可以把整个项目文件夹里除了 `data`、`tools`、`tmp` 之外的东西都拖进去，效果一样。

---

## 第二步：创建免费数据库（Neon）

便签内容要存在数据库里，才能重启不丢。

1. 打开 https://neon.tech ，点 **Sign up**，选择 **Continue with GitHub**（用第一步的 GitHub 账号登录）。
2. 创建项目：
   - Project name：随便，例如 `note-planet`
   - Region：选 **Singapore**（新加坡，离 Render 新加坡节点近）
   - Postgres version 默认即可
3. 创建后进入项目，找到 **Connection string**（连接串），点 **Copy**。它长这样：

```
postgresql://用户名:密码@ep-xxxx.ap-southeast-1.aws.neon.tech/neondb?sslmode=require
```

4. 先把它粘贴到记事本里备用。

> Neon 免费层有 0.5GB 存储，放便签绰绰有余；项目闲置会自动休眠，你打开网站时会自动唤醒（几秒）。

---

## 第三步：在 Render 部署

1. 打开 https://render.com ，点 **Get Started**，选择 **GitHub** 登录并授权。
2. 登录后点右上角 **New +** → **Blueprint**。
3. 选择你第一步创建的仓库 `note-planet`，点 **Connect**。
4. Render 会自动读取仓库里的 `render.yaml`，显示一个叫 `note-planet` 的服务，点 **Apply**。
5. 在环境变量设置里，把 **DATABASE_URL** 的值填成第二步复制的 Neon 连接串，保存。
6. 等待构建和部署（第一次约 3–5 分钟）。状态变成 **Live** 后，页面顶部会显示你的网址，类似：

```
https://note-planet-xxxx.onrender.com
```

> 如果 Blueprint 方式没成功，也可以用：**New + → Web Service** → 选仓库 → Runtime 选 Node → Build Command 填 `npm install` → Start Command 填 `node server.js` → 添加环境变量 `DATABASE_URL` → Create Web Service。

---

## 第四步：开始使用并分享

1. 浏览器打开 `https://你的服务名.onrender.com`。
2. 创建你的便签墙（**用这个网址创建**，不要用 localhost）。
3. 进入主人链接后，点「🔗 邀请朋友」复制**邀请链接**，发给朋友即可。
4. 这个链接就是永久地址，不依赖你的电脑；朋友点开就能看、能留言。

---

## 免费层的两个小提醒

1. **首次打开可能慢**：Render 免费服务在 15 分钟没人访问后会“休眠”，下一次打开需要等 30–60 秒唤醒，之后就正常了。
   - 想让它尽量不休眠：注册 https://uptimerobot.com （免费），添加一个 HTTP 监控，每 5 分钟访问一次你的网址即可。
2. **数据存哪里**：便签存在 Neon 数据库里，Render 重启、重新部署都不会丢。**千万不要删掉 Neon 项目**。

---

## 常见问题

**Q：Render 构建失败怎么办？**
- 看日志最后几行；常见原因是仓库里缺少 `package.json` 或 `server.js`。
- 确认 Runtime 是 Node，Build Command 是 `npm install`，Start Command 是 `node server.js`。

**Q：打开显示 502 / 一直在转圈？**
- 免费服务在唤醒，等 1 分钟刷新即可。
- 或到 Render 控制台看服务是否处于 Live。

**Q：留言没保存 / 刷新就没了？**
- 检查 Render 的环境变量 `DATABASE_URL` 是否填对了 Neon 连接串（要包含 `?sslmode=require`）。
- 保存环境变量后需要重新部署一次。

**Q：国内打开 onrender.com 慢？**
- Render 新加坡节点相对快；如果还是很慢，可以换用 Fly.io（同样支持免费额度和持久卷，部署方式见 DEPLOY.md 里的 Docker 方案）。

**Q：我本地 `data/db.json` 里旧的便签会带过去吗？**
- 不会自动带。免费部署用的是新的 Neon 数据库，部署后重新创建便签墙即可。
- 如果你确实想迁移旧数据，把 `data/db.json` 发给懂技术的朋友，或告诉我，我可以给一个导入脚本。

---

## 一句话总结

上传代码到 GitHub → 在 Neon 建免费数据库 → 在 Render 点 Blueprint 部署 → 得到 `https://xxx.onrender.com` → 用这个网址创建便签墙、复制邀请链接分享。
