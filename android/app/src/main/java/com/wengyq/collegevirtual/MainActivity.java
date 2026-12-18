package com.wengyq.collegevirtual;

import android.annotation.SuppressLint;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.View;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import androidx.appcompat.app.AppCompatActivity;

import java.io.IOException;
import java.io.InputStream;

/**
 * WebView 壳：加载打包进 assets/www 的 uni-app H5 产物。
 *
 * 为什么不用 file:// 直接开：
 * H5 产物用的是 <script type="module">，而 ES module 在 file:// 协议下会被 CORS 策略拦截
 * （file 源被视为 opaque origin），表现为白屏且控制台报 "Access to script ... has been blocked"。
 * 这里用 shouldInterceptRequest 把 https://app.local/ 映射到 assets/www，
 * 让页面跑在一个「正常源」下，module 脚本与 fetch 都能正常工作。
 */
public class MainActivity extends AppCompatActivity {

    /** 虚拟域名：只在本 WebView 内部用于拦截，不产生真实网络请求 */
    private static final String BASE_URL = "https://app.local/";
    private static final String ASSET_ROOT = "www";

    private WebView webView;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        FrameLayout root = new FrameLayout(this);
        webView = new WebView(this);
        root.addView(webView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT));
        setContentView(root);

        WebSettings s = webView.getSettings();
        // 游戏逻辑全在本地 JS 里，必须开 JS
        s.setJavaScriptEnabled(true);
        // 存档走 uni.setStorageSync -> localStorage，必须开 DOM Storage
        s.setDomStorageEnabled(true);
        // 允许读取 assets 内的相对资源
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(true);
        // 禁缓存会让每次启动都重新解析资源，没必要；保留默认缓存行为
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        // 不让页面自己缩放，交给 meta viewport 控制（产物里已有 viewport 声明）
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);

        // 所有请求都拦到 assets/www 下，不发起真实网络访问（本游戏完全离线）
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                String url = request.getUrl().toString();
                if (!url.startsWith(BASE_URL)) return null;

                String path = url.substring(BASE_URL.length());
                if (path.isEmpty()) path = "index.html";
                // 去掉查询串与锚点，assets 里没有这些
                int cut = path.indexOf('?');
                if (cut >= 0) path = path.substring(0, cut);
                cut = path.indexOf('#');
                if (cut >= 0) path = path.substring(0, cut);

                try {
                    InputStream in = getAssets().open(ASSET_ROOT + "/" + path);
                    return new WebResourceResponse(mimeOf(path), "UTF-8", in);
                } catch (IOException e) {
                    // 找不到就交回默认处理（页面会显示 404，便于排查缺文件）
                    return null;
                }
            }
        });

        webView.loadUrl(BASE_URL + "index.html");
    }

    /** 只覆盖 WebView 需要的几类；类型给错会让浏览器拒绝执行 module 脚本 */
    private static String mimeOf(String path) {
        if (path.endsWith(".html")) return "text/html";
        if (path.endsWith(".js") || path.endsWith(".mjs")) return "application/javascript";
        if (path.endsWith(".css")) return "text/css";
        if (path.endsWith(".json")) return "application/json";
        if (path.endsWith(".png")) return "image/png";
        if (path.endsWith(".jpg") || path.endsWith(".jpeg")) return "image/jpeg";
        if (path.endsWith(".svg")) return "image/svg+xml";
        if (path.endsWith(".woff")) return "font/woff";
        if (path.endsWith(".woff2")) return "font/woff2";
        if (path.endsWith(".ttf")) return "font/ttf";
        return "application/octet-stream";
    }

    /**
     * 返回键：优先让页面内的路由后退，退无可退再退出应用。
     * uni-app 的 H5 路由是 hash 模式，用 canGoBack 判断即可。
     */
    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        if (keyCode == KeyEvent.KEYCODE_BACK && webView != null && webView.canGoBack()) {
            webView.goBack();
            return true;
        }
        return super.onKeyDown(keyCode, event);
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.setVisibility(View.GONE);
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
