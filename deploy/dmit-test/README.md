# DMIT 博客测试站

测试站通过 Cloudflare Quick Tunnel 暴露临时 HTTPS 地址。链接可公开访问，页面已设置禁止索引。请只用独立测试密码，避免把隐私内容发布到测试站。隧道进程重启后地址会变化，下面的命令从本次启动日志中查询当前地址。

```sh
deploy/dmit-test/url.sh
```

在地址后加 `/diary/edit/?tab=announcement` 打开站主编辑室。Mac 上的密码单独保存在 `~/.config/lemusakuya-blog/dmit-test-password.txt`，不进仓库。服务器端的 `/etc/lemublog-test/editor.env` 仅供测试 API 服务读取。

## 更新已部署的测试站

在仓库根目录操作。构建脚本从本地 HEAD 导出源码，复用已经安装的 pnpm 依赖，输出到临时目录。更新内容前先在本地提交需要部署的改动。无需推送或连接 Vercel。隧道换地址后可用相同流程更新页面的规范网址、订阅链接与点赞计数所用的域名。

```sh
url=$(deploy/dmit-test/url.sh)
deploy/dmit-test/build.sh "$url"
# 把下一行的路径换成构建输出的 Preview directory
deploy/dmit-test/publish.sh /path/to/preview
```

发布脚本校验上传文件，检查后端语法，重启独立的测试 API，验证就绪后再切换静态目录。它只用于已配置好的测试服务器。静态站禁用 Twikoo、GTM 和 Clarity。日记、图片和公告只写测试库，重新发布不会重置内容。番剧数据在构建时同步，详见仓库中文说明。

## 服务器布局

| 服务 | 监听地址 | 作用 |
| --- | --- | --- |
| lemublog-test-web | 127.0.0.1:18480 | 单独运行的 Nginx，使用 /etc/lemublog-test/nginx.conf，根目录为 /srv/lemublog-test/current |
| lemublog-test | 127.0.0.1:18481 | Node.js 与 SQLite，仅处理 /api/diary |
| lemublog-test-tunnel | 127.0.0.1:18482 | cloudflared 的本机状态端口，隧道向外连接并转发给测试 Nginx |

三个服务都以 systemd 动态用户运行，并限制了 CPU 和内存。测试站不依赖系统 Nginx 的站点配置。独立的 Node.js 可执行文件和 cloudflared 位于 `/opt/lemublog-test/`，升级时单独维护。服务单元位于 `/etc/systemd/system/`，副本在本目录中。

首次启动时，API 在事务中从 `/opt/lemublog-test/seed/` 的公开 feed 响应 `diary.json`、公告响应 `announcement.json` 与 `images/` 导入测试数据。之后直接使用 `/var/lib/lemublog-test/blog.sqlite`。数据库与站点发布目录独立。存档时使用 SQLite 在线备份或在测试 API 停止时复制数据库。

## 运行检查与停用

以下命令在 DMIT 上执行。停止这三个测试服务后，测试数据库和发布文件会保留。

```sh
systemctl is-active lemublog-test lemublog-test-web lemublog-test-tunnel
curl -fsS http://127.0.0.1:18482/ready
curl -fsS 'http://127.0.0.1:18480/api/diary?action=session'
# 仅在结束测试时执行
systemctl disable --now lemublog-test-tunnel lemublog-test-web lemublog-test
```
