# 规格索引

- [001 · 舞台与导播台改版](spec-001-broadcast-pages/spec.md)
- [002 · 工位表演与弹幕队列](spec-002-stage-line/spec.md)
- [003 · 按礼物答谢](spec-003-gift-replies/spec.md)
- [004 · Windows 桌面直播](spec-004-windows-desktop/spec.md)
- [005 · 桌面设置与开发启动](spec-005-native-settings/spec.md)
- [006 · 云端回复与大肥鱼娘桌面设置](spec-006-cloud-studio/spec.md)
- [007 · 本场上下文与傲娇主播](spec-007-live-context/spec.md)
- [008 · 资源中心与桌面图标](spec-008-resource-center/spec.md)
- [009 · ds-live、可选显卡加速与直播间监控](spec-009-ds-live/spec.md)
- [010 · 无人值守的自主内容](spec-010-autonomous-show/spec.md)
- [011 · 按需准备显卡推理](spec-011-on-demand-gpu/spec.md)
- [012 · 自动回复直播评论](spec-012-comment-replies/spec.md)
- [013 · 大肥鱼的直播说话方式](spec-013-character-replies/spec.md)
- [014 · 老板巡岗与今日小任务](spec-014-desk-play/spec.md)
- [015 · 抖音官方 CLI 桌面集成](spec-015-official-cli/spec.md)
- [016 · Mac Apple 芯片版与 Windows x64 发布](spec-016-desktop-releases/spec.md)
- [017 · 设置导航与资源中心整理](spec-017-settings-layout/spec.md)
- [018 · 抖音连接与 AI 视频](spec-018-douyin-connection/spec.md)
- [019 · 本人作品与评论备用通道](spec-019-creator-fallback/spec.md)

涉及多页联动或改变用户行为时，复制 [_template](_template/) 到 `spec-编号-短名/`，按下面的顺序维护：

1. `spec.md` 定目标、边界、验收条件；`plan.md` 定改动范围、实施顺序和最小验证。
2. 完成后在 `acceptance.md` 记实际结果：PASS、FAIL 或待验证，列出相关证据和未覆盖环境；失败写清现象，返工后只复验受影响项。
3. 模板、计划和历史截图都不等于这次的验收结果。
