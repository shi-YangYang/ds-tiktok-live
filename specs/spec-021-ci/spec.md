# CI

检查内容遵循通用 AGENTS 第 29 节；触发条件按用户最新要求覆盖默认规则，仅在 PR 创建（pull_request.opened）时运行一次。PR 更新、重新打开、关闭／合并、push 与 workflow_dispatch 均不触发。只做 CI，不改变发布策略或增加 CD。

- macOS arm64、Windows x64：固定 Node 22.23.5、CI Python 3.11.9 及 Rust 1.99.0；矩阵显式指定 arm64／x64；Actions 固定提交 SHA，版本集中在 workflow。
- npm ci 和 Cargo --locked，不更新锁文件；npm 仅缓存下载。
- JS/Python 语法、服务导入图、设置页构建、显式离线测试清单、Rust 类型检查／单元测试／编译。项目无 ESLint 或独立 TypeScript 检查配置，不把 esbuild 称为 TypeScript 类型检查。
- 浏览器只跑本地或全量拦截的夹具；不加载个人登录态，不安装声音模型／DSH，不使用 API 密钥。需要真实服务、DSH 或媒体引擎的测试不自动执行，混合套件中的 SDK 用例明确跳过。
- 只读仓库权限，不持久化 Git 凭据，不签名、不发布、不部署。旧运行可以取消，平台之一失败不取消另一平台。
- 验收：workflow 语法有效，本机运行相同入口及可用平台的 Rust 检查；云端及 Windows 结果须首次推送后确认，不以本机通过代替。

保留其他对话的 Skill／视频及文档改动，本任务不提交或推送。

首次离线回归暴露视频 SSE 测试按网络块独立解码 UTF-8 的问题：9000 个中文字中的跨块字符被误解为替换符。测试读取改用流式 TextDecoder，保留完整正文和敏感字段的原有断言，不修改业务实现。原生编译使用临时 TAURI_CONFIG 清空安装器资源映射，避免把未暂存的服务包当成编译前提。

CI Python 与安装包发行版分开：`actions/python-versions` 的 3.11.18 只有 Linux 构建，不能用于这两个 Runner；3.11.9 已核对 darwin-arm64 和 win32-x64 包。安装包继续使用原有 Python 3.11.18，不降级用户运行时。Node 22.23.5、Rust 1.99.0 的 rustc／cargo／标准库以及锁定 Playwright 的 Chromium／Headless Shell／FFmpeg 均核对了双平台下载地址。修复后需要新建 PR 才会自动使用新配置；重新运行旧工作流仍使用旧提交。

本地验收：展开 Actions 原始 macOS Python 3.11.9 包，以其 arm64 解释器检查 11 个 Python 文件并通过两项 Python 离线回归；actionlint 通过。Windows 完整流水线仍需在新提交上执行，下载地址存在不等于执行通过。

Windows 测试目录与调度：离线测试步骤把 TMPDIR／TEMP／TMP 指向 runner.temp，避免把工作区夹具建在受保护的 AppData 下；生产目录保护不变。三读并发夹具以同批请求全部到达后统一释放响应，保留并发数、队列、分页、冷却和限流断言，不再靠 4ms 实时时延碰出重叠。并发屏障有 5 秒失败期限，不会因串行回归无限等待。
