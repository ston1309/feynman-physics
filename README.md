# 费曼物理

初中物理的抽卡、选卡和录音讲解网站。使用 Vue 3、Vite、Node.js、Express 和 SQLite。

## 运行

在本项目目录中使用 Node.js 24.4 或更新版本。

```powershell
npm.cmd ci
npm.cmd run build
npm.cmd start
```

访问 [本机网站](http://127.0.0.1:4173)。开发时运行 `npm.cmd run dev`，前端和 API 使用同一端口。

首次启动会在 `data/admin-login.txt` 生成管理员账号和随机密码。「登录」后进入管理空间。学生在登陆窗口注册自己的账号。已有数据库会保留账号、卡片、录音和评阅。

## 用法

- 学生可以从全部或指定章节随机抽卡，也可以进入卡库搜索并选卡。点击卡片后用麦克风录制，或上传音频，试听后提交。录音可在「我的讲解」中回放并查看评阅。
- 管理员可添加知识卡、筛选待评阅记录、播放录音，并在概念准确、表达清晰、举例迁移三个维度上各打 1–5 分，填写掌握程度和评语。
- 内置卡库来自《老谭初中物理小考点卡片》。“查看卡片内容”按顺序显示原卡图片。卡片索引和图片位于 content 目录，部署时需一并提供。

## 接入小程序和 iOS

后端接口前缀为 `/api/v1`。Web 使用 HttpOnly 会话 Cookie。原生客户端可通过登录接口的 `client: "native"` 获取会话令牌，后续请求带上 `Authorization: Bearer <token>`。微信及 iOS 独立客户端需后续开发。

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| GET | `/chapters` | 章节和卡片数 |
| GET | `/cards?chapterId=&q=` | 浏览及搜索卡片，参数可省略 |
| GET | `/cards/draw?chapterId=&exclude=` | 抽取卡片，可传章节和上次抽取的卡片 ID |
| GET | `/cards/:id/reference` | 卡片参考要点与原文 |
| GET | `/lessons/:id` | 本节完整原文 |
| POST | `/auth/register` | 学生注册，提交 `username`、`name`、`password`，可传 `client` |
| POST | `/auth/login` | 登录，提交 `username`、`password`，可传 `client` |
| POST | `/auth/logout` | 注销当前会话 |
| POST | `/recordings?cardId=…&duration=…` | 以音频文件字节作为正文上传，时长为秒 |
| GET | `/recordings?status=all&offset=0` | 查看本人的录音和评阅，每页 30 条 |
| GET | `/recordings/:id/audio` | 播放音频，支持 Range |
| GET | `/admin/recordings?status=pending` | 管理员查看讲解 |
| PUT | `/admin/recordings/:id/review` | 保存评阅 |
| POST | `/cards` | 管理员添加卡片 |
| GET | `/daily-cards?month=YYYY-MM` | 查看本人当月学习牌，省略月份时读取北京时间当前月 |
| PUT | `/daily-cards/:day/audio?duration=…` | 上传或替换今日学习牌录音，日期为 `YYYY-MM-DD`，正文为音频字节 |
| GET | `/daily-cards/:day/audio` | 回放本人的学习牌录音 |
| GET | `/admin/daily-cards/calendar?month=YYYY-MM` | 查看指定月份内各日期的学习牌数量 |
| GET | `/admin/daily-cards?day=YYYY-MM-DD&offset=0` | 查看指定日期的学习牌，按页返回 |
| GET | `/admin/daily-cards/:day/audio/:userId` | 管理员回放指定账号的学习牌录音 |

原生录音上传需设置真实的音频类型，如 `audio/mp4` 或 `audio/webm`。Web 录音限制为 3 分钟，服务端限制单文件 20 MB 并校验常见音频容器签名。重试时可使用同一个 `Idempotency-Key`，避免重复提交。微信小程序可读取录音文件为二进制后按此契约提交。

公网运行需要支持常驻 Node.js 进程的主机、HTTPS 和持久化数据目录。可以通过项目根目录的 `.env` 或进程环境设置 `HOST`、`PORT`、`DATA_DIR` 和 `COOKIE_SECURE=1`，在首次启动前可设置 `ADMIN_USERNAME`、`ADMIN_PASSWORD` 初始化管理员。手机浏览器通过 HTTPS 才能调用麦克风，桌面本机可使用回环地址。录音和评阅保存在 SQLite 中，部署时将数据目录纳入备份。

运行 `npm.cmd test` 验证录音访问权限、评阅持久化和新增卡片流程。运行 `npm.cmd run import:cards` 校验教材卡片索引并打印分章数量。
