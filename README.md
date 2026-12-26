# Re:Learn · Max’s Blog

[阅读博客](https://blzzc.github.io/Personal-blog-site/) · [下载作者工作台](https://blzzc.github.io/Personal-blog-site/ReLearn-Author.zip) · [旧版轨道日志](https://blzzc.github.io/Personal-blog-site/orbital/)

用自己的话，把学到的知识讲清楚。

## 读者

首页支持搜索、按发布时间排序和列表或网格切换。文章底部可以写一条 1 至 50 字的短评。点击「去 GitHub 提交」会打开预填好的公开 Issue，保留标题并确认提交。返回文章后可刷新查看。浏览文章和评论无需登录，留言需要 GitHub 账号。

每条评论对应一个公开 Issue。标题由 `[Re:Learn] ` 和文章编号组成。博客只显示匹配的、未关闭的用户 Issue，忽略空白、超长正文、机器人和拉取请求。显示时合并空白并按可见字符计数。关闭对应 Issue 即可从博客隐藏评论，GitHub 原帖仍可能公开可见。GitHub 自身的输入框不受博客字数限制。遇到接口限流时可以稍后刷新。


**私人备份可能含有草稿及未公开配图，请勿上传。** 已发布的文章和图片可在 Git 历史中保留。浏览器存储可能因清理数据而失效，定期将私人备份保存在本机。

## 开发

公开站点完全静态，发布目录为分支 `main` 的 `/docs`。启动本地预览可运行 `python3 -m http.server 5173 --bind 127.0.0.1 --directory docs`。使用 Node.js 22 或更高版本运行 `node test.mjs`。更新作者工作台后运行 `node pack.mjs` 重新打包。

旧版源码备份在 [backup/orbital-log](https://github.com/blzzc/Personal-blog-site/tree/backup/orbital-log)，原版发布文件保留在 `docs/orbital/`。
