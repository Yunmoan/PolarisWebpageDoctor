# Polaris Webpage Doctor · 网页诊断工具

项目代号 **Polaris**。打开页面即检测当前浏览器或 WebView，可以导出 JSON、生成可离线解析的二维码，以及导入他人发来的报告。诊断、压缩和解析均在浏览器内完成。

## 本地运行

安装 Node.js 22 或更高版本，运行以下命令，打开 [本地预览](http://127.0.0.1:4173)。修改源码后重新运行 `npm run dev` 即可更新预览。

```sh
npm ci
npm run dev
```

## EdgeOne Pages 部署

(国际版)  [![使用 EdgeOne Makers 部署](https://cdnstatic.tencentcs.com/edgeone/pages/deploy.svg)](https://edgeone.ai/pages/new?repository-url=https://github.com/Yunmoan/PolarisWebpageDoctor)  (国内版)  [![使用 EdgeOne Makers 部署](https://cdnstatic.tencentcs.com/edgeone/pages/deploy.svg)](https://console.cloud.tencent.com/edgeone/makers/new?repository-url=https://github.com/Yunmoan/PolarisWebpageDoctor)

- **Git 导入**。使用仓库根目录。`edgeone.json` 指定 Node.js 22、构建命令 `npm run build -- --git-deploy` 和输出目录 `dist`。Edge Functions 从仓库根目录的 `edge-functions/` 部署。
- **直接上传**。本地执行 `npm ci` 和 `npm run build`，然后将 `dist` 文件夹上传到 EdgeOne。使用 ZIP 时，将 `index.html`、`edgeone.json` 和 `edge-functions/` 放在压缩包最外层。 [EdgeOne 直接上传文档](https://pages.edgeone.ai/document/direct-upload)

部署后，在有问题的浏览器或 WebView 中打开该站点的 HTTPS 地址。使用同一设备上可正常工作的浏览器再采集一次，便于对照。

## 检测范围

| 分类       | 采集内容                                                                                                            |
| ---------- | ------------------------------------------------------------------------------------------------------------------- |
| 浏览器详情 | 产品与版本、根据 UA 推断的引擎和操作系统、完整 User-Agent、Client Hints、视口与 DPR、硬件概要和嵌入标志             |
| 脚本执行   | 经典脚本、ES Module 静态导入、ES2015–2020 和 ES2022 代表性语法、Dedicated Worker 实际执行及内建 API                |
| 页面渲染   | 外部 CSS 是否生效，Flexbox、Grid、自定义属性的实际尺寸，现代 CSS 语法和网页字体加载                                 |
| 连接与资源 | 当前页面和探针的地址、HTTP 协议、TLS 版本与加密套件、DNS 和握手时序、同源 XHR、Fetch、iframe、Service Worker 和 CSP |
| 图形与媒体 | Canvas 2D、WebGL、WebGL 2 绘制及读回像素，PNG、WebP、AVIF 实际加载，浏览器声明的媒体类型支持                        |
| 存储与接口 | Local Storage、Session Storage 临时读写，浏览器提供的存储、离线、安全和实时通信 API                                 |

检测进度按已完成的探针计数，结果默认展示详情。右栏结论汇总经典脚本、模块、代表性现代语法、基础样式、Flexbox、Grid、CSS 变量及同源 XHR、Fetch 共九项基线。其余诊断继续独立展示。

公网出口 IP 和归属信息由浏览器直接向 IPIP.NET 查询。IPv4 默认遮住末段，IPv6 默认遮住后四组，点击地址本身可以切换。报告导出保留本机诊断数据，IP 和归属信息仅在独立查询区显示。 [IPIP.NET 查询接口](https://myip.ipip.net/json)

`/api/connection` 从 EdgeOne 读取当次同源请求的 HTTP 和 TLS 元数据。普通静态托管或本地 HTTP 仍可运行诊断，TLS 版本和套件按部署能力显示。握手耗时来自浏览器的导航计时，连接复用和缓存可能没有独立计时。地址只保存 HTTP(S) 的主机与路径，省略查询参数、锚点和身份验证信息。 [EdgeOne 请求字段](https://edgeone.ai/document/52690)

页面主体采用 HTML、带基础回退的 CSS 和 ES5 脚本。WebView 禁止 JavaScript 或主脚本未加载时，页面会保留基础 HTML 提示。工具不采集 Cookie 内容、既有本地存储数据、账号、引荐 URL 或完整 GPU 标识符。存储检测使用临时条目并立即清理。

## 分享与解析

1. **JSON**。点击「下载报告」，或在「查看原始数据」中复制。接收方可通过「导入报告」打开文件。
2. **二维码**。点击「生成二维码」。可直接分享或复制全部分片文本，也可按页复制或下载 PNG 图片。接收方可上传原图或导入二维码文本，分片顺序不限。

报告使用带版本号的 JSON 结构。二维码通过 `WD1` 分片封装压缩后的完整报告，导入时会检查分片归属、内容完整性及报告结构。二维码和 JSON 均包含环境信息，建议分享前查看原始报告。

报告组件随页面发布在 `site/assets/vendor/`，包含 pako 2.1.0、qrcode-generator 2.0.4 和 jsQR 1.4.0 的浏览器发行文件及许可证。
