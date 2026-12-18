<script setup lang="ts">
import { onLaunch, onShow, onHide } from "@dcloudio/uni-app";
onLaunch(() => {
  console.log("App Launch");
});
onShow(() => {
  console.log("App Show");
});
onHide(() => {
  console.log("App Hide");
});
</script>
<style>
/* 校园条漫色板。页面与组件用 var() 取色，避免各处再写一套灰。 */
page,
body {
  --paper: #f6f0e4;
  --card: #fffdf8;
  --ink: #2a241c;
  --stamp: #c23b2e;
  --ginkgo: #e7b23c;
  --board: #3d6b4f;
  --muted: #6e6458;
  --faint: #a3988a;
  --line: 4rpx solid #2a241c;
  --shadow: 6rpx 6rpx 0 #2a241c;
  background-color: #f6f0e4;
  color: #2a241c;
}

button::after {
  border: none;
}
</style>
