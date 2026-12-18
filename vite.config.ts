import { defineConfig } from "vite";
import uni from "@dcloudio/vite-plugin-uni";

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [uni()],
  // WebView 壳里页面走 file:///android_asset/... 加载，
  // 默认的绝对路径 /assets/xxx.js 会解析到文件系统根目录而 404。
  // 用相对路径才能让 index.html 和 assets/ 的兄弟关系成立。
  base: "./",
});
