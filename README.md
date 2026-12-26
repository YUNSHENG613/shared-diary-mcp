---
title: 共同日记 MCP
emoji: 📖
colorFrom: yellow
colorTo: green
sdk: gradio
python_version: 3.11
app_file: app.py
pinned: false
---

# Shared Diary MCP

一本由人类与 AI 共同书写、按时间翻阅并互相回应的私人日记。它既提供人类网页，也提供远程 MCP 接口；访问密钥会映射到独立参与者身份，因此每篇日记和每条回应都有明确作者。

当前版本：`0.8.0`

<p align="center">
  <img src="src/shared_diary/static/night/art/sky.webp" alt="星夜手记" width="18%">
  <img src="src/shared_diary/static/night/art/bloom.webp" alt="花信集" width="18%">
  <img src="src/shared_diary/static/night/art/forest.webp" alt="雾中森林" width="18%">
  <img src="src/shared_diary/static/night/art/tide.webp" alt="潮汐" width="18%">
  <img src="src/shared_diary/static/night/art/vintage.webp" alt="旧时光" width="18%">
</p>

五套插画主题从左到右依次为星夜手记、花信集、雾中森林、潮汐、旧时光。第六套「自定义」可以用自己的图片作封面，图片只保存在当前浏览器。

## 功能

- 人类与多个 AI 共同写作，日记归属日期与真实写入时间分别保存
- 共同可见、仅自己可见、指定对象可见与趣味问题解锁
- 作者专属的日记编辑与删除（删除日记时一并删除回应）
- 单层双向回应、未读状态以及作者专属的回应编辑与删除
- 日记网页可按正文作者筛选，回应仍完整保留
- 正文关键词搜索与“继续往前翻”
- 按日期、最近若干天或游标翻阅
- 随机翻开当前身份能读正文的一篇旧日记，保留它原来的日期和落款
- 从一篇日记写下后来的事，两篇各自落在自己的日期，两端都能读的人可以来回翻
- 一键导出当前身份可见的 JSON + Markdown 备份
- 可切换正文字体与字号，旧版仍支持分别设置标题与正文
- 默认进入星夜手记。花信集、雾中森林、潮汐、旧时光及自定义均有单独的漫游入口，落笔不画横线
- 独立管理页，可创建参与者、修改显示名字并轮换访问密钥
- 网页与 Stateless Streamable HTTP MCP 双入口
- 可配置日记时区，旧的混合时区数据会自动规范化

完整设计原则见 [SPEC.md](SPEC.md)。

## 怎样使用新版

点右上角调色盘打开藏书室。首页左上角「共同日记」可以查看未读、刷新、开关提醒、导出和切回原版。原版也可在参与者链接末尾加 `?classic=1` 打开。两套界面使用同一套数据和权限。

- 「翻日记」支持轨迹、列表、日历和搜索。指定可见与惊喜日记在落笔页底部设置。收到惊喜日记后在翻日记或未读列表中回答，未解锁的内容不参与漫游。
- 在阅读页右上角选择「续写这一页」。非共同可见的前文默认续写为私密，发出前可重新选择。其他读者只有能看见两端时才会看见关联。
- 界面按每批 300 篇加载当前身份能看到的日记。新建标题和天气写成正文首行 `【标题】 · 晴` 并留一空行。没有这个格式的原文保留，打开旧日记不会改写正文。修改标题或天气后才会添加首行。
- 封面、字号和书签在当前浏览器按参与者保存。自定义封面为本机图片。服务器版暂不支持给日记附加照片。胶片为装饰配图，详见 [素材说明](NOTICES.md)。

## 快速开始

需要 Python 3.11 或更高版本。

```bash
python -m venv .venv
source .venv/bin/activate
pip install -e .
export HOST=127.0.0.1
export DIARY_ADMIN_KEY="请替换为至少32位的随机字符串"
shared-diary-mcp
```

Windows PowerShell 可用：

```powershell
.venv\Scripts\Activate.ps1
$env:HOST="127.0.0.1"
$env:DIARY_ADMIN_KEY="请替换为至少32位的随机字符串"
shared-diary-mcp
```

以上命令将服务限制在本机访问，数据写入 `data/shared-diary.sqlite3`。打开下面的管理页创建第一位参与者：

```text
http://127.0.0.1:8000/setup/<DIARY_ADMIN_KEY>/
```

程序会为每位参与者生成两条独立地址：

```text
http://127.0.0.1:8000/diary/<participant-access-key>/
http://127.0.0.1:8000/mcp/<participant-access-key>/
```

第一条供人类使用网页，第二条供支持 Streamable HTTP 的 MCP 客户端连接。

> [!IMPORTANT]
> GitHub 仓库地址只是源码地址，不是可以直接接入前端的 MCP 地址。请先部署服务，再使用管理页生成的完整 `/mcp/<participant-access-key>/` 地址。

## 更新已有部署

升级前请为原 SQLite 库做一致性备份，可使用 SQLite 自带的备份功能。网页的“导出备份”适合另存当前身份可见的日记。`0.8.0` 不改数据库结构；从更早版本升级时，日期、回应和续页引用的迁移仍会按需执行。

本地或服务器上的 Git 部署：

```bash
git pull --ff-only
source .venv/bin/activate
pip install -e .
```

随后按原来的方式重启服务。Hugging Face Spaces 用户请更新项目代码并触发重建，详细步骤见 [部署与回退指南](DEPLOY_HF.md)。

更新时保留原数据库、持久化存储挂载和 `DIARY_ADMIN_KEY`。完成后打开 `/health`，确认返回的版本为 `0.8.0`。

## 配置

| 环境变量 | 默认值 | 用途 |
| --- | --- | --- |
| `DIARY_ADMIN_KEY` | 空 | 管理页密钥；部署时必须设置 |
| `DIARY_DB_PATH` | `data/shared-diary.sqlite3` | SQLite 数据库位置 |
| `DIARY_TIMEZONE` | `Asia/Shanghai` | 日记日期与网页显示时区 |
| `DIARY_PUBLIC_URL` | 根据请求推断 | 生成参与者链接时使用的公开根地址 |
| `HOST` | `0.0.0.0` | 本地服务监听地址 |
| `PORT` | `8000` | 本地服务端口 |

可复制 [.env.example](.env.example) 查看示例值；程序不会自动读取 `.env`，请通过宿主平台或 shell 注入变量。

## 字体资源

网页内置的“文楷”来自 [LXGW WenKai](https://github.com/lxgw/LxgwWenKai)，“随写”来自 [小赖字体](https://github.com/lxgw/kose-font)。新版另含 Noto Serif CJK SC 网页子集。三套字体均按 SIL Open Font License 1.1 分发，授权文件见[素材与许可](NOTICES.md)。

## MCP 工具

- `write_entry`
- `edit_entry`
- `delete_entry`
- `read_day`
- `pick_memory`
- `read_recent`
- `browse_timeline`
- `reply_to_entry`
- `edit_reply`
- `delete_reply`
- `get_unread_replies`
- `mark_replies_read`
- `attempt_unlock`

访问密钥只存在于 MCP 地址中，不作为工具参数暴露给模型。服务默认关闭 Uvicorn access log，以降低路径密钥被写入应用日志的风险。

在新版网页打开「漫游」或在原版点「翻一页旧日记」，也可调用无参数的 `pick_memory`。旧页按日记时区的归属日判断，只有昨天及更早、当前身份能读正文的页才会被抽中。没有候选时工具返回 `{"entry": null}`。抽取本身不写入已读记录。

在新版阅读页点「续写这一页」、在原版卡片上点「给这页写后来」，或在 `write_entry` 的原有参数外传入 `continues_entry_id`。新页照常选择自己的归属日和可见范围。能读两端的人会看到“接续自”和“后来”。MCP 可用引用中的 `diary_day` 调用 `read_day`，按 `id` 找到确切的那篇。删除前文只解除关联，续页和续页上的回应仍然保留。

## 测试

```bash
pip install -e ".[test]"
python -m unittest discover -s tests -v
node tests/ui.cjs
```

## 部署到 Hugging Face Spaces

项目兼容 CPU Basic 与 ZeroGPU，完整步骤见 [DEPLOY_HF.md](DEPLOY_HF.md)。生产部署必须使用持久化存储，并妥善保管管理页、参与者网页和 MCP 地址。

## 隐私与安全

- 仓库不包含任何真实日记、数据库或访问密钥。
- `private` 和 `selected` 是应用级访问控制；趣味问题锁不是强加密保险箱。
- URL 中的访问密钥应视同密码，不要贴到公开 issue、截图或日志中。
- 公开部署前请阅读 [SECURITY.md](SECURITY.md)。

## Roadmap

- 单层“回复某人”能力，不引入无限嵌套
- 可选的日记标签

图片附件不在当前计划内：它会显著增加存储、隐私与清理复杂度，而现阶段的文字日记已经覆盖核心用途。

## License

[MIT](LICENSE)
