# 部署到云服务器（永久访问）

目标：把「便签星球」放到一台 7×24 在线的服务器上，绑定自己的域名，得到一个**永久有效**的分享链接，不再依赖你自己的电脑。

部署后：

- 朋友打开 `https://你的域名/s/xxxx?share=...` 随时都能访问；
- 便签数据保存在服务器磁盘上，服务器重启也不丢；
- 不需要你电脑开机。

下面以 **Ubuntu 22.04 / 24.04** 的服务器为例，全程复制粘贴即可。

---

## 0. 你需要准备

1. **一台云服务器（VPS）**：1 核 1G 内存就够，系统选 Ubuntu 22.04 或 24.04。
   - 国内：腾讯云轻量、阿里云轻量（绑定域名需要 ICP 备案）
   - 不想备案：香港 / 新加坡 / 日本节点，或 Hetzner、Vultr、DigitalOcean
2. **一个域名**：几十元/年，例如 `note-planet.com`。**没有域名也可以**，用免费的二级域名即可（见下面「0.1 没有域名怎么办」）。
3. **服务器的公网 IP**、root 密码或 SSH 密钥。

> 费用参考：入门 VPS 约 ¥10–30/月，域名约 ¥30–70/年。国内服务器 + 域名需要在云厂商处做 ICP 备案（免费，约 1–2 周）。

---

## 0.1 没有域名怎么办（免费二级域名）

不想买域名，可以用免费的二级域名，同样能申请到 HTTPS 证书。下面两种选一种，然后**跳过第 1 节**，直接看第 2 节。

### 方式 A：DuckDNS（推荐，地址固定）

1. 打开 https://www.duckdns.org ，用 GitHub / Google 等账号登录；
2. 在 "add domain" 里填一个名字，比如 `note-planet`，点 add domain，得到 `note-planet.duckdns.org`；
3. 在页面顶部 "current ip" 填你的服务器公网 IP，点 "update ip"；
4. 把 `Caddyfile` 第一行改成 `note-planet.duckdns.org`，然后在第 5 节执行 `docker compose up -d --build`；
5. 打开 `https://note-planet.duckdns.org` 就能访问。

> 免费版需要偶尔登录 DuckDNS 保活（长期不登录可能被暂停）；服务器公网 IP 变了也要回来更新一次。

### 方式 B：sslip.io（零注册，最省事）

不需要注册：只要把 `Caddyfile` 第一行写成「你的服务器 IP + `.sslip.io`」。例如服务器 IP 是 `1.2.3.4`，就写：

```
1.2.3.4.sslip.io {
	encode zstd gzip
	reverse_proxy app:3000
}
```

然后在第 5 节重新 `docker compose up -d --build`，访问 `https://1.2.3.4.sslip.io` 即可。

> sslip.io 是公共免费服务，偶尔会遇到证书申请限流；如果 HTTPS 一直申请不下来，可改用 DuckDNS，或暂时先用 `http://服务器IP:3000`。

### 方式 C：干脆不用域名（无 HTTPS）

如果只想内部或临时用，可以不用域名、也不装 Caddy：

- 删掉 `docker-compose.yml` 里的 `caddy` 服务；
- 给 `app` 加上端口映射 `ports: ["3000:3000"]`；
- 直接访问 `http://服务器IP:3000`。

---

## 1. 域名解析

在域名服务商（阿里云/腾讯云/Cloudflare 等）的 DNS 解析里添加：

| 记录类型 | 主机记录 | 记录值 |
| --- | --- | --- |
| A | `@` | 你的服务器公网 IP |
| A | `www` | 你的服务器公网 IP |

等几分钟，用 `ping 你的域名` 能返回服务器 IP 就说明生效了。

---

## 2. 连接服务器

Windows 自带 SSH，打开 PowerShell：

```powershell
ssh root@你的服务器IP
```

首次连接输入 `yes`，再输入密码。

---

## 3. 安装 Docker

```bash
# 官方一键脚本（海外/香港服务器推荐）
curl -fsSL https://get.docker.com | sh
systemctl enable --now docker
```

如果服务器在国内、下载慢，改用系统源：

```bash
apt update
apt install -y docker.io docker-compose-v2
systemctl enable --now docker
```

国内服务器拉取镜像慢的话，可配置镜像加速（可选）：

```bash
mkdir -p /etc/docker
cat > /etc/docker/daemon.json <<'EOF'
{
  "registry-mirrors": ["https://docker.m.daocloud.io"]
}
EOF
systemctl restart docker
```

检查：

```bash
docker --version
docker compose version
```

---

## 4. 把项目上传到服务器

### 方式 A：从你的电脑直接传（最简单）

在**你电脑的项目目录**打开 PowerShell，执行（把 IP 换成你的）：

```powershell
ssh root@你的服务器IP "mkdir -p /opt/note-planet/data"
scp -r server.js package.json public Dockerfile .dockerignore docker-compose.yml Caddyfile root@你的服务器IP:/opt/note-planet/
```

如果想把**现在已有的便签数据**一起搬过去，再执行：

```powershell
scp data\db.json root@你的服务器IP:/opt/note-planet/data/db.json
```

> `tools/`（隧道工具）、`tmp/`、`tests/` 不需要上传。

### 方式 B：用 Git（如果你把代码放到了仓库）

```bash
cd /opt
git clone 你的仓库地址 note-planet
cd note-planet
mkdir -p data
```

---

## 5. 改域名并启动

1. 编辑 `Caddyfile`，把第一行的域名换成你自己的域名（买来的域名，或 DuckDNS / sslip.io 免费域名）：

```bash
cd /opt/note-planet
nano Caddyfile
```

把 `note-planet.example.com` 改成 `note-planet.com`（或 `www.note-planet.com`），保存（`Ctrl+O` 回车，`Ctrl+X` 退出）。

2. 启动：

```bash
cd /opt/note-planet
docker compose up -d --build
```

3. 看日志，等 Caddy 自动申请证书：

```bash
docker compose logs -f caddy
```

看到 `certificate obtained successfully` 就表示 HTTPS 已就绪（首次约 10–30 秒）。

> 如果暂时没有域名，只想用 `http://服务器IP:3000` 访问，把 `docker-compose.yml` 里的 `caddy` 服务删掉，并给 `app` 加上 `ports: ["3000:3000"]`，再执行一次 `docker compose up -d --build`（不推荐，没有 HTTPS）。

---

## 6. 验证并拿到永久链接

1. 浏览器打开 `https://你的域名`，能看到「便签星球」首页。
2. 用**这个域名**创建便签墙，创建完成后进入的是「主人链接」。
3. 点页面右上角「邀请朋友」→ 复制**邀请链接**，发给朋友即可。这个链接以你的域名为前缀，永久有效。

示例：

```
https://note-planet.com/s/5c4082f5?share=46c9242a5b090cead53b382f
```

---

## 7. 安全组 / 防火墙

在云厂商控制台的**安全组**里放行：

- `22`（SSH，建议限制来源 IP）
- `80`（HTTP，申请证书用）
- `443`（HTTPS）

如果服务器开了 `ufw`：

```bash
ufw allow 22/tcp
ufw allow 80/tcp
ufw allow 443/tcp
ufw enable
```

---

## 8. 数据备份

所有便签都在 `data/db.json`，把它备份就等于备份全部数据：

```bash
cd /opt/note-planet
tar -czf ~/note-planet-data-$(date +%F).tar.gz data
```

建议加到定时任务（每天凌晨 3 点备份，保留最近 7 天）：

```bash
crontab -e
```

加入一行：

```
0 3 * * * cd /opt/note-planet && tar -czf ~/note-planet-data-$(date +\%F).tar.gz data
```

恢复时把 `db.json` 放回 `/opt/note-planet/data/`，再 `docker compose restart app` 即可。

---

## 9. 更新版本

以后改了代码，重新上传到 `/opt/note-planet`，然后：

```bash
cd /opt/note-planet
docker compose up -d --build
```

数据在 `./data` 卷里，升级不会丢。

---

## 10. 常见问题

**Q：打不开 / 一直转圈？**
- 域名解析是否生效（`ping 你的域名` 是否返回服务器 IP）；
- 云厂商安全组和系统防火墙是否放行了 80/443；
- `docker compose ps` 看两个容器是否都在 `running`。

**Q：Caddy 证书申请失败？**
- 域名必须已经解析到这台服务器，且 80 端口能被公网访问；
- 国内服务器绑域名需要先完成 ICP 备案。

**Q：会不会丢数据？**
- 只要不删除 `/opt/note-planet/data` 目录就不会丢；
- **不要执行 `docker compose down -v`**（`-v` 会删除数据卷定义，容器数据目录是挂载到宿主机的，风险仍要避免）；
- 按第 8 节做定期备份最稳妥。

**Q：80/443 被占用？**
- 服务器上如果已装 Nginx/Apache，先停掉：`systemctl stop nginx`，或改用 Nginx 反代方案（见附录）。

**Q：我想用国内服务器但又不想备案？**
- 只能选择香港/新加坡/日本等地的服务器，或用海外 VPS。

---

## 附录：不用 Docker（systemd 直接跑）

不想装 Docker 也可以直接用 Node + systemd：

```bash
# 1. 安装 Node.js 22
curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
apt install -y nodejs

# 2. 放代码
mkdir -p /opt/note-planet/data
# 用第 4 节的方式把 server.js、public 上传到 /opt/note-planet

# 3. 创建服务
useradd -r -s /usr/sbin/nologin note-planet || true
chown -R note-planet:note-planet /opt/note-planet
cat > /etc/systemd/system/note-planet.service <<'EOF'
[Unit]
Description=Note Planet
After=network.target

[Service]
WorkingDirectory=/opt/note-planet
ExecStart=/usr/bin/node server.js
Environment=PORT=3000
Restart=always
User=note-planet

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable --now note-planet
systemctl status note-planet
```

然后用 Nginx 反向代理到 `127.0.0.1:3000`，并用 certbot 申请证书：

```bash
apt install -y nginx certbot python3-certbot-nginx
cat > /etc/nginx/sites-available/note-planet <<'EOF'
server {
    listen 80;
    server_name 你的域名;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
EOF
ln -s /etc/nginx/sites-available/note-planet /etc/nginx/sites-enabled/
nginx -t && systemctl reload nginx
certbot --nginx -d 你的域名
```
