# DMIT 正式站

正式入口为 [lemusakuya.com](https://lemusakuya.com/)，[站主编辑室](https://lemusakuya.com/diary/edit/?tab=announcement) 使用正式站独立密码。www 以 308 跳转到主域名并保留路径和查询。测试站保留在另一组服务中。

## 访问和数据

| 组件 | 地址或路径 | 用途 |
| --- | --- | --- |
| Cloudflare Tunnel | lemublog-dmit-prod | 两个已代理的网站 CNAME 连接 DMIT 的出站隧道。其他 Host 返回 404 |
| lemublog-web | 127.0.0.1:18580 | 独立 Nginx。只暴露 current/public 和 /api/diary |
| lemublog | 127.0.0.1:18581 | 站主认证、日记、公告及上传图片。只允许访问本机网络 |
| lemublog-tunnel | 127.0.0.1:18582 | 隧道健康检查与指标 |
| 当前版本 | /srv/lemublog/current | 指向一个 release 目录，包含 public、server.mjs 和 REVISION |
| 持久数据 | /var/lib/lemublog/blog.sqlite | 首次启动从 /opt/lemublog/seed 导入公开内容，此后独立保存 |
| 备份 | /var/backups/lemublog | 每天 19:30 UTC 生成 SQLite 在线备份，保留最近 7 个成功日期，包含图片 |

Node 和 cloudflared 的独立可执行文件位于 /opt/lemublog，更新时单独维护。/etc/lemublog/ 存放 nginx.conf、tunnel.yml、editor.env 和 tunnel.json。后两份文件仅 root 可读，不进入仓库。隧道只使用该隧道的运行凭证。系统 Nginx、Xray、域名邮件及测试站使用其他配置。

## 发布更新

在 Mac 项目根目录使用已安装的依赖和 SSH 别名 DMIT_America。先将内容提交到要发布的本地分支，然后执行以下命令。构建导出 HEAD，未提交的改动和本机环境文件不会进入发布包。

```sh
pnpm test
deploy/dmit/build.sh
# 用上一步输出的 Production directory 替换路径
deploy/dmit/publish.sh /path/to/lemublog-production.XXXXXX
```

发布脚本校验文件，原子切换版本链接，重启博客 API 并测试首页和动态接口。检查失败时尝试切回上一版。数据库不随代码回滚。GitHub 推送仍遵循原仓库的 Vercel 配置，DMIT 采用独立发布。评论仍由原 Twikoo 服务提供。Bangumi 在每次构建时同步，主接口临时不可用时使用同账号完整快照并尝试同步在看进度。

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
