# DMIT 正式站

正式入口为 [lemusakuya.com](https://lemusakuya.com/)，[站主编辑室](https://lemusakuya.com/diary/edit/?tab=announcement) 使用正式站独立密码。www 以 308 跳转到主域名并保留路径和查询。测试站保留在另一组服务中。

## 访问和数据

| 组件 | 地址或路径 | 用途 |
| --- | --- | --- |
| Cloudflare Tunnel | lemublog-dmit-prod | 两个已代理的网站 CNAME 连接 DMIT 的出站隧道。其他 Host 返回 404 |
| lemublog-web | 127.0.0.1:18580 | 独立 Nginx。只暴露 current/public 和 /api/diary |
| lemublog | 127.0.0.1:18581 | 站主认证、日记、公告、技能、点赞及上传图片。只允许访问本机网络 |
| lemublog-tunnel | 127.0.0.1:18582 | 隧道健康检查与指标 |
| 当前版本 | /srv/lemublog/current | 指向一个 release 目录，包含 public、server.mjs 和 REVISION |
| 持久数据 | /var/lib/lemublog/blog.sqlite | 首次启动从 /opt/lemublog/seed 导入公开内容，此后独立保存 |
| 备份 | /var/backups/lemublog | 每天 19:30 UTC 生成 SQLite 在线备份，保留最近 7 个成功日期，包含图片 |

Node 和 cloudflared 的独立可执行文件位于 /opt/lemublog，更新时单独维护。/etc/lemublog/ 存放 nginx.conf、tunnel.yml、editor.env 和 tunnel.json。后两份文件仅 root 可读，不进入仓库。隧道只使用该隧道的运行凭证。系统 Nginx、Xray、域名邮件及测试站使用其他配置。

## 自动发布

向 GitHub 的 `main` 推送更新即可。可在 [Build and Check](https://github.com/LemuSakuya/LemuSakuyaBlog/actions/workflows/build.yml) 查看每次发布的状态，或在该页选择 main 手动重跑。拉取请求只执行检查和构建。仓库保留原 Vercel 集成。

工作流在 GitHub 执行测试、Astro 检查和生产构建。通过后，独立的 Deploy to DMIT 作业下载本次构建的发布包，不运行仓库中的构建脚本。服务器以低权限账号解包，检查文件、校验和与 GitHub 公开 main 最新提交，拒绝过期版本。静态文件和 API 一起切换。仅当 API 包变化或服务未运行时重启 API。内部健康检查失败会恢复上一个版本。公网检查失败时请先核对隧道和实际版本。自动发布保留当前及上一次自动部署的目录，手动发布目录单独保留。

- [dmit-production 环境](https://github.com/LemuSakuya/LemuSakuyaBlog/settings/environments) 只允许 main 分支。环境机密 `DMIT_DEPLOY_KEY` 是专用 SSH 私钥，`DMIT_KNOWN_HOSTS` 是从已验证主机获得的单行 `IPv4 ssh-ed25519 公钥`。IP 变更后应核实指纹并更新后者。
- DMIT 的 `lemublog-deploy` 账号仅允许专用公钥通过强制命令提交发布包，禁止端口转发及交互终端。服务端接收脚本固定安装在 /opt/lemublog，由 root 管理。仓库里的接收脚本修改不会自动替换服务器上的管理程序。
- 轮换部署密钥时，生成专用 Ed25519 密钥对，将公钥和本目录的 `install-receiver.sh`、`receive.sh`、`unpack.py` 放在 DMIT 的同一临时目录。审核后以 root 在该目录执行 `bash install-receiver.sh /绝对路径/部署公钥.pub`，然后更新环境机密中的私钥。此操作会替换专用账号原先的公钥。请勿使用个人登录密钥。
- 目前服务器通过 HTTPS 查询公开仓库 main。若要将仓库改为私有，请先为该查询配置受限的只读权限。

## 日记、知识库与技能展示

首页和 `/diary/` 显示同一份日记。`/knowledge/` 在构建时按已发布文章的分类生成知识库，各分类页链接到原文。完整的文章列表在 `/posts/`，原来的数字分页地址仍然有效。

在 [技能展示](https://lemusakuya.com/skills/) 选择「編輯技能」，用站长密码登录后可新增、修改或删除。学习时间按开始、结束月份计算，留空结束月份表示持续至今。等级和熟练度可以分别手动设置，选择「自動」或清空百分比即可恢复自动计算。

首次保存前读取 `src/data/skills-seed.json`。保存后使用正式站 SQLite 中的 `profile/skills.json`，随整库备份，后续发布不会覆盖。读取使用 `GET /api/diary?action=skills`，写入使用 `save-skill` 和 `delete-skill`，要求有效的站长会话和当前版本。遇到版本冲突时，请保留未保存的修改，重新载入最新数据后再编辑。

## 点赞计数

博客悬浮爱心、文章爱心分别累计，每个公网 IP 每天全站合计可赞 100 次，北京时间零点刷新额度。同一网络出口下的设备共享额度。打开的前台页面每 5 秒同步一次，重新聚焦时立即同步。首页和文章按钮均使用 `/api/diary?action=likes`，该接口允许访客点赞，日记和公告写入仍需站主登录。

正式站通过 Cloudflare Tunnel 和本机 Nginx 读取 `CF-Connecting-IP`，不信任客户端提交的 IP 或 `X-Forwarded-For`。请保持源站只监听回环地址。每日额度以带密钥的 IP 摘要记录，跨天后第一次写入清理旧批次。同一批请求重试只累计一次。数据和站主内容共用 SQLite 备份。生产打包时从 `dist/api/allPostMeta.json` 提取允许的文章 ID，旧 Abacus 可读取的计数在 `server/like-seed.json`，只初始化缺失的计数。不要把浏览器缓存的旧点赞队列导入数据库。

本机执行 `pnpm dev` 使用独立的 `cache/likes-dev.sqlite`。运行 `node --test scripts/likes.test.mjs` 检查多客户端、并发、重试和跨日行为。发布后可通过以下命令只读检查额度和计数。

```sh
curl -fsS 'https://lemusakuya.com/api/diary?action=likes'
```

## 修改站长密码

正式站日记、公告、技能展示共用 DMIT 上 `/etc/lemublog/editor.env` 的 `DIARY_ADMIN_PASSWORD`。在 Mac 仓库根目录运行以下命令。SSH 别名 DMIT_America 需要能登录。按提示输入两次新密码，输入不回显。使用 24 到 128 位大小写字母、数字、短横线或下划线。

```sh
./deploy/dmit/password.sh
./deploy/dmit/password.sh --check
```

脚本只更新正式站的密码和本机 `~/.config/lemusakuya-blog/dmit-production-password.txt`，重启博客 API 并检查服务。旧登录会话将失效。手动在服务器修改该环境文件时，执行 `systemctl restart lemublog.service` 生效，并单独更新本机副本。请勿把站长密码提交到 Git 或配置到 GitHub Actions。测试站和 Vercel 各有独立密码。

## 手动发布

在 Mac 项目根目录使用已安装的依赖和 SSH 别名 DMIT_America。先将内容提交到要发布的本地分支，然后执行以下命令。构建导出 HEAD，未提交的改动和本机环境文件不会进入发布包。

```sh
pnpm test
deploy/dmit/build.sh
# 用上一步输出的 Production directory 替换路径
deploy/dmit/publish.sh /path/to/lemublog-production.XXXXXX
```

发布脚本校验文件，原子切换版本链接，重启博客 API 并测试首页和动态接口。检查失败时尝试切回上一版。数据库不随代码回滚。评论仍由原 Twikoo 服务提供。Bangumi 在每次构建时同步，主接口临时不可用时使用同账号完整快照并尝试同步在看进度。

## 检查和恢复

在 DMIT 运行以下命令。

```sh
systemctl is-active lemublog lemublog-web lemublog-tunnel lemublog-backup.timer
curl -fsS http://127.0.0.1:18582/ready
curl -fsSI -H 'Host: lemusakuya.com' http://127.0.0.1:18580/
curl -fsSI https://lemusakuya.com/
cat /srv/lemublog/current/REVISION
systemctl list-timers lemublog-backup.timer
```

公网响应中的 X-Blog-Origin 应为 dmit。可用 `systemctl start lemublog-backup.service` 手动更新当日备份。服务器本机备份无法抵御整台服务器丢失，定期把备份另存到可信设备。还原时只停 lemublog.service，先另存当前数据库，再将经完整性检查的副本放回 StateDirectory，保持原属主及 0600 权限，重启并复核图片和公告。

### 切回 Vercel

切换前核实 [Vercel 备用站](https://lemusakuya-blog.vercel.app/) 可用并确认数据差异。DMIT 上新发表的日记、图片和公告不会自动写回 Vercel Blob。先备份新数据，避免在两个站点同时编辑。

迁移前的 Cloudflare 网站记录如下。恢复时仅调整这两条，保留 MX、TXT、邮件服务 CNAME 和 i 子域名。原 www 记录未绑定到博客项目，迁移前访问 www 存在证书错误，回退时应先检查对应的 Vercel 域名绑定和证书。

| 名称 | 类型 | 目标 | 代理 | TTL |
| --- | --- | --- | --- | --- |
| @ | A | 216.198.79.1 | 仅 DNS | 自动 |
| www | CNAME | cname.vercel-dns.com | 仅 DNS | 自动 |
