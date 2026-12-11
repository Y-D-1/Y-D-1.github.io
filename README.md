# 鱼栋一的个人主页

华东师范大学数学与应用数学专业的个人主页与课程笔记。在线浏览 [个人主页](https://y-d-1.github.io/) 和 [课程笔记](https://y-d-1.github.io/notes/)。

页面由 HTML、CSS 和 JavaScript 组成。GitHub Pages 从 `main` 分支的根目录发布。在仓库目录运行 `python3 -m http.server 8000 --bind 127.0.0.1` 后，可以在浏览器打开 `http://127.0.0.1:8000/`。

首页在 `index.html`。资料目录可切换课程笔记和习题集，再按数学分支、课程和章节浏览。每个 `notes/<课程路径>/index.html` 都能直接阅读，后续章节位于同目录的 `chapter-XX.html`。公式保留原生 MathML 并使用 MathJax 的 TeX 字体排版，定理、定义、命题与证明有可链接的锚点，以及 `data-course`、`data-chapter`、`data-kind`、`data-branch` 属性。

在笔记目录勾选课程或章节，通过「导出讲义」可下载含公式与插图的独立 HTML，也可按条目类型摘选并附上证明。每门课的「阅读 PDF」保留打印版入口。

[笔记全览](https://y-d-1.github.io/notes/concepts/) 可以按名称、编号或关键词搜索各课的定义、定理、命题、证明、例题和小节正文，并对照同一概念的课程出处。网页使用自托管的 MathJax TeX 字体，所有课程和习题集的 PDF 共用泛函分析的彩色 LaTeX 模板。

[习题集](https://y-d-1.github.io/notes/?type=exercises) 包括数学分析 III、泛函分析、流形上的分析和微分几何。讲义保留随堂例题，独立习题册可从目录或配套讲义进入。

作者从 LaTeX 源码库的 `web-notes/build.py` 重新生成章节、插图和 `notes/catalog.json`。将网站检出目录作为参数传入，加上 `--pdf` 会同时编译 `files/` 中的打印版。静态站点可直接部署到 GitHub Pages。

课程笔记仅供学习交流，请勿用于商业用途。界面设计参考 [wexuo/home](https://github.com/wexuo/home) 与 [JieYueGo/me](https://github.com/JieYueGo/me)，沿用原站设计署名。代码许可见 [LICENSE](LICENSE)。
