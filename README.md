# 工单助手（DSH 插件）

工单助手是 DeepSeek Harness（DSH）左侧栏的独立页面：在对话中发送含传票号的截图，助手自动识别全部传票号并查询整机工单与 ATE 产测属性候选；完整工单信息、筛选、候选选择与导入确认均在「工单助手」页面内完成，对话侧不执行导入。

- 仓库：<https://github.com/wawmb/dsh-workorder-assistant>
- 包名：`dsh-workorder-assistant`
- 适用版本：DSH `^0.4.0-rc.1`

## 安装

在已安装 DSH 的机器上执行（以默认的 `desktop` profile 为例）：

```powershell
dsh plugin --profile desktop add github:wawmb/dsh-workorder-assistant
```

如果想固定到某个提交，避免后续推送影响正在使用的版本：

```powershell
dsh plugin --profile desktop add github:wawmb/dsh-workorder-assistant#<40位提交SHA>
```

也可以先通过 SSH 克隆源码，再从本地目录安装：

```powershell
git clone git@github.com:wawmb/dsh-workorder-assistant.git
dsh plugin --profile desktop add ./dsh-workorder-assistant
```

使用其他 profile 时，把 `desktop` 换成对应 profile 名。

## 首次配置

仓库**不包含 `config.ini`，也没有任何账号密码**。安装后有两种配置方式：

1. 点击左侧栏「工单助手」→ 右上角「登录设置」，填写账户、密码和服务器地址并保存（密码留空保存表示不修改已保存的密码）。
2. 参照仓库里的 `config.ini.example`，在插件目录手动创建 `config.ini`。

登录信息以**明文**保存在插件目录的 `config.ini` 中，请勿把填好的 `config.ini` 提交到仓库。服务器地址默认为 `https://192.168.96.248`，可按实际环境修改；支持自签名 HTTPS 证书。

## 使用流程

1. 发送含传票号的截图；助手从图片中读取全部传票号（多行也支持，一次传入并去重）并调用 `workorder_query`，对话里只反馈简要查询结果。
2. 点击左侧栏的「工单助手」入口（与「插件市场」并列的独立图标，有新的对话查询结果时会自动打开该页面），查看完整工单字段、提取的关键词和全部候选产测属性；支持修改匹配名称重新筛选、勾选「仅显示 NR01 开头」、点击传票号标签切换多条查询结果，也可以直接在界面里输入传票号查询。每个传票号标签右侧都有「×」，可删除不再需要的查询结果；删除后自动切换到剩余标签，全部删完则显示空状态，导入记录不受影响。
3. 在界面中点击候选行选中产测属性，再点「导入所选产测属性」并二次确认；导入前会先检查传票号是否已导入，导入结果实时显示在下方。

对话侧只有 `workorder_query` 一个查询工具，不提供导入工具；导入只能在左侧栏「工单助手」页面由用户手动完成。

## 说明

- 仅使用 Node.js 内置模块，无需额外依赖。
- 纯 JavaScript，不需要构建脚本，从 Git 安装时无需授权执行 `prepare`。
- 登录会话按会话保存在内存中，重新查询会重新登录。
