# 社区模板

这里收集使用 SIGNAL 创作的配置。页面中的“贡献模板”入口指向本说明。

## 添加社区模板

网页部署只发布 `dist/`，因此模板配置和注册信息都放在 `dist/community-templates/`。

1. 将项目 JSON 保存为 `dist/community-templates/<id>.json`。使用小写英文、数字和连字符作为唯一 ID。
2. 在 `dist/community-templates/registry.json` 增加注册项：

   ```json
   {
     "id": "my-template",
     "name": "模板显示名称",
     "description": "简短效果简介",
     "category": "community",
     "author": {
       "name": "作者署名",
       "url": "https://space.bilibili.com/123456"
     },
     "file": "my-template.json"
   }
   ```

3. 作者主页可以省略。链接只接受标准的 `https://space.bilibili.com/<数字UID>`，不带查询参数；非法链接会作为纯文本署名显示。
4. 可选地把预览图片放在 `dist/community-templates/`，并在注册项添加如 `"preview": "./community-templates/my-template.png"`。未提供图片时，模板卡片会从项目配置生成预览画面。
5. 运行 `node --test tests/*.test.mjs` 检查模板项目格式、时间轴及其他范围约束，再检查页面预览和导出行为。动画配置应保留在项目 JSON 中，署名只显示在模板库。

注册表加载和项目 JSON 规范化由模板库统一处理，不需要为新模板修改业务逻辑或 UI。新增配置时只需添加项目文件和注册信息。

## 如何投稿

1. 在页面完成配置，点击“导出配置”，保存 JSON 文件。
2. [提交模板投稿 Issue](https://github.com/Lylighte/signal-replica/issues/new?template=template-submission.md)，填写名称、简介、作者署名和可选的 Bilibili 主页，并上传 JSON。预览截图或视频为可选项。
3. 投稿者需确认拥有提交权限，并同意项目收录、公开展示及随项目发布。第三方素材需另外确认其来源和授权。
4. 维护者核对授权、项目兼容性及资源引用后，添加项目文件和注册信息。

也可以直接提交 Pull Request：

```text
dist/community-templates/
  registry.json
  my-template.json
  my-template.png   # 可选
```

请尽量保留投稿中的内部 ID、动画参数、时间轴、音频和视觉设置。修改项目 `meta.name` 与 `meta.description` 以外的内容前，先向作者确认。

## 使用收录的配置

选中模板并点击“应用”，或下载对应的 JSON 后在页面点击“导入配置”。已注册模板也可以从模板库导出。

要更新模板，更新对应的项目 JSON 和注册项；要删除模板，从注册表移除对应项并删除项目文件及预览图。不要仅删除 JSON 而遗留注册信息。

配置不会包含本机导入的音频、字体和图片文件；如模板依赖这些素材，请在说明中提供来源、授权及重新载入方法。项目代码许可证不自动授予社区模板或其外部素材的使用权。

更多提交说明见 [CONTRIBUTING.md](../CONTRIBUTING.md)。
