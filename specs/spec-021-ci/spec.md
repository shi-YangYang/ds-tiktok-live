# CI

检查内容遵循通用 AGENTS 第 29 节；触发条件按用户最新要求覆盖默认规则，仅在 PR 创建（pull_request.opened）时运行一次。PR 更新、重新打开、关闭／合并、push 与 workflow_dispatch 均不触发。只做 CI，不改变发布策略或增加 CD。

- macOS arm64、Windows x64：固定 Node 22.23.5、Python 3.11.18（与打包工具一致）及 Rust 1.99.0；Actions 固定提交 SHA，版本集中在 workflow。
- npm ci 和 Cargo --locked，不更新锁文件；npm 仅缓存下载。
- JS/Python 语法、服务导入图、设置页构建、显式离线测试清单、Rust 类型检查／单元测试／编译。项目无 ESLint 或独立 TypeScript 检查配置，不把 esbuild 称为 TypeScript 类型检查。
- 浏览器只跑本地或全量拦截的夹具；不加载个人登录态，不安装声音模型／DSH，不使用 API 密钥。需要真实服务、DSH 或媒体引擎的测试不自动执行，混合套件中的 SDK 用例明确跳过。
- 只读仓库权限，不持久化 Git 凭据，不签名、不发布、不部署。旧运行可以取消，平台之一失败不取消另一平台。
- 验收：workflow 语法有效，本机运行相同入口及可用平台的 Rust 检查；云端及 Windows 结果须首次推送后确认，不以本机通过代替。

保留其他对话的 Skill／视频及文档改动，本任务不提交或推送。

首次离线回归暴露视频 SSE 测试按网络块独立解码 UTF-8 的问题：9000 个中文字中的跨块字符被误解为替换符。测试读取改用流式 TextDecoder，保留完整正文和敏感字段的原有断言，不修改业务实现。原生编译使用临时 TAURI_CONFIG 清空安装器资源映射，避免把未暂存的服务包当成编译前提。
