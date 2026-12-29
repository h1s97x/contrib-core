# TODO

> 更新：2026-12-30。CI 已统一为 CNB `.cnb.yml`（见 `docs/ci-template.md`），
> GitHub Actions 校验 workflow 已移除；旧版本号与旧 tag 信息不再在此记录。

## 待办

- [ ] 用真实 token 端到端验证 CNB / GitLab 数据源（当前仅离线 mock 测试；
      CNB 需要 `CNB_TOKEN`，GitLab 需要 `PRIVATE-TOKEN`）。
- [ ] 评估 GitLab 数据源的长期风险：`users/{user}/calendar.json` 是用户主页
      接口，不是 `/api/v4` 稳定 API；必要时改为 events 分页聚合。
- [ ] 下个 tag 触发一次完整 `tag_push` 发布链路，验证 Docker 镜像构建与 8 壳
      发布（含双端 `main` 一致性预检）；本轮不改 tag、不发 release。
- [ ] 用户侧操作：轮换历史对话中曾明文出现过的访问令牌，并确认未写入仓库。
