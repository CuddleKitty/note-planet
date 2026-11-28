# 一边体验一边更新：开发与发布流程

这套流程的目标：**本地改代码立刻能看效果**，满意了再发布给朋友；线上的数据和正在使用的朋友不会被打断。

---

## 一、本地开发预览（推荐日常这么用）

双击项目里的 **`dev.bat`**，它会：

- 用 **3001 端口**启动站点的开发副本；
- 数据存在 `data-dev/`，和正式的 `data/` 分开，随便折腾不怕弄乱真实便签；
- 修改 `public/` 下的 `styles.css`、`app.js`、`index.html` 后，**刷新浏览器就能看到**；
- 修改 `server.js` 后，服务会**自动重启**。

然后打开：http://localhost:3001

手机想一起看：手机连同一个 WiFi，浏览器打开 `http://你电脑的IP:3001`（电脑 IP 在 `ipconfig` 里看 IPv4 地址）。

> 命令行用户也可以直接 `npm run dev`（默认 3000 端口、`data/` 数据）。

---

## 二、想边改边让朋友体验（先用临时链接）

如果你现在用的是那个 `trycloudflare` 临时链接：

1. 正常启动正式服务（双击 `start-public.bat` 会启动 3000 端口 + 公网隧道）；
2. 改完后端代码，需要重启一下 3000 的服务，隧道地址不变，朋友刷新页面就是新版本；
3. 改前端文件不需要重启，朋友刷新即可看到。

> 这条路 0 成本、改动立刻生效，缺点是你的电脑要一直开着。

---

## 三、发布到线上（长期、不依赖电脑）

### 如果用 Render（免费云，推荐）

1. 安装 **GitHub Desktop**（https://desktop.github.com ），用你的 GitHub 账号登录；
2. 把项目文件夹添加为仓库（Add existing repository），每次改完：
   - 左下角写一句说明（如“改了便签颜色”）
   - 点 **Commit to main** → **Push origin**
3. Render 检测到 GitHub 有新提交，会**自动重新部署**（约 2–4 分钟）；
4. Render 控制台 → 你的服务 → **Events** 看进度；部署坏了可以点 **Rollback** 回到上一个版本。

> 不用记 git 命令，GitHub Desktop 就是“本地文件夹 ↔ GitHub”的同步工具。

### 如果用 VPS + Docker

改完代码后，把改动文件上传到服务器，再重新构建：

```bash
# 在你电脑上（只传改过的文件）
scp server.js root@服务器IP:/opt/note-planet/
scp -r public/* root@服务器IP:/opt/note-planet/public/

# 在服务器上
cd /opt/note-planet
docker compose up -d --build
```

数据在 `./data` 卷或数据库里，重新构建不会丢。

---

## 四、上线前自检（很重要）

1. 关掉开发窗口，先跑一遍测试：

```powershell
node tests/smoke.mjs
```

看到「通过 38 项，失败 0 项」就放心。

2. 用手机打开一次，重点看：首页、创建便签墙、贴一张（打字和手写）、邀请面板。

3. **动数据库结构之前**，先备份：

- 本地：把 `data/db.json` 复制一份；
- 线上（Neon）：在 Neon 控制台用 **Backup / Restore** 或导出 SQL。

---

## 五、给改动“留后悔药”

强烈建议从现在起用 Git 管理版本：

- 每完成一个小功能就提交一次（GitHub Desktop 点两下）；
- 改坏了想回到前一天：GitHub 上找到那次提交，或让 Render 回滚；
- 不要把 `data/`、`tools/`、`node_modules/` 提交上去（项目里的 `.gitignore` 已经帮你排除了）。

---

## 常见的三种“发布”对应关系

| 你在哪改 | 怎么让朋友看到 |
| --- | --- |
| 本地 `dev.bat`（3001） | 先自己预览，满意后再发布 |
| 临时隧道（3000） | 重启一下服务即可，地址不变 |
| Render（onrender.com） | GitHub Desktop 提交推送，自动部署 |
| VPS（域名） | scp 上传 + `docker compose up -d --build` |
