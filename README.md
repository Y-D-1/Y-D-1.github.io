# 鱼栋一的个人主页

华东师范大学数学与应用数学专业的个人主页与课程笔记. 在线浏览 [个人主页](https://y-d-1.github.io/) 和 [课程笔记](https://y-d-1.github.io/notes/).

页面由 HTML、CSS 和 JavaScript 组成. GitHub Pages 从 `main` 分支的根目录发布. 在仓库目录运行 `python3 -m http.server 8000 --bind 127.0.0.1` 后，可以在浏览器打开 `http://127.0.0.1:8000/`.

首页在 `index.html`. 资料目录可切换课程笔记和习题集，再按数学分支、课程和章节浏览. 每门课程和习题集都从 `notes/<课程路径>/index.html` 进入，按章加载，侧栏可直接跳到任一章的小节. 旧版整本页面的书签会定位到对应章节中的原位置. 公式在发布时由 KaTeX 排版，保留 MathML 供屏幕阅读器读取，定理、定义、命题与证明有可链接的锚点，以及 `data-course`、`data-chapter`、`data-kind`、`data-branch` 属性.

「全部资料」按学科排列，同一门课的笔记和习题相邻. 搜索支持课程名、章节、课程层次和本科修读年级，例如 `Graduate Course` 或 `Year 2`. 当前分类没有匹配项时，资料页会从笔记全览中列出前三条结果. 两个搜索入口之间可以带着关键词切换，浏览课程列表时无需加载全文搜索数据.

手机阅读时可从顶栏打开「目录」，查看当前小节或跳到其他章节. 选择小节后目录自动收起，直接关闭则保留原来的阅读位置. 页脚的最后构建时间采用北京时间（UTC+8）.

每门课的「阅读 PDF」提供打印版. 打印版文件名统一使用小写英文和连字符，笔记以 `-notes.pdf` 结尾，习题集以 `-exercises.pdf` 结尾. 浏览器打开旧地址时由 GitHub Pages 的 `404.html` 转到新文件，并保留页码和命名目标. 下载工具请直接使用新地址.

[笔记全览](https://y-d-1.github.io/notes/concepts/) 从集合与映射出发，按数学结构串起各分支. 定义、定理、证明与习题依概念编排，正文附有单课出处，同一概念的不同表述并列呈现. 搜索可按名称、编号或正文关键词定位段落. 网页使用站内的 KaTeX 字体，所有课程和习题集的 PDF 共用泛函分析的彩色 LaTeX 模板.

[习题集](https://y-d-1.github.io/notes/?type=exercises) 包括数学分析 III、泛函分析、流形上的分析和微分几何. 讲义保留随堂例题，独立习题册可从目录或配套讲义进入.

作者从 LaTeX 源码库的 `web-notes/build.py` 重新生成章节、插图和 `notes/catalog.json`. 将网站检出目录作为参数传入，加上 `--pdf` 会同时编译 `files/` 中的打印版. 静态站点可直接部署到 GitHub Pages.

课程笔记仅供学习交流，请勿用于商业用途. 界面设计参考 [wexuo/home](https://github.com/wexuo/home) 与 [JieYueGo/me](https://github.com/JieYueGo/me)，沿用原站设计署名. 代码许可见 [LICENSE](LICENSE).
