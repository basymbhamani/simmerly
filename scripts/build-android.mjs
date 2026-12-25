import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';

const rootDir = process.cwd();
const apiDir = path.join(rootDir, 'src', 'app', 'api');
const tempApiDir = path.join(rootDir, '.api-route-backup');
const androidDir = path.join(rootDir, 'android');
const buildApk = process.argv.includes('--apk');
const universalMode = process.argv.includes('--universal');
const envLocalPath = path.join(rootDir, '.env.local');
const tempEnvLocalPath = path.join(rootDir, '.env.local.build-backup');

function run(cmd, cwd = rootDir, extraEnv = {}) {
  console.log(`\n> ${cmd}`);
  execSync(cmd, {
    cwd,
    stdio: 'inherit',
    env: { ...process.env, ...extraEnv },
  });
}

function patchAndroidShareIntent() {
  const manifestPath = path.join(androidDir, 'app', 'src', 'main', 'AndroidManifest.xml');
  if (fs.existsSync(manifestPath)) {
    let manifest = fs.readFileSync(manifestPath, 'utf8');
    if (!manifest.includes('android.intent.action.SEND')) {
      const shareFilter = `
            <intent-filter android:label="Save to Simmerly">
                <action android:name="android.intent.action.SEND" />
                <category android:name="android.intent.category.DEFAULT" />
                <data android:mimeType="text/plain" />
                <data android:mimeType="text/html" />
            </intent-filter>
        </activity>`;
      manifest = manifest.replace('</activity>', shareFilter);
      console.log('Patched AndroidManifest.xml with native Share Sheet (ACTION_SEND) support.');
    } else if (!manifest.includes('text/html')) {
      manifest = manifest.replace(
        '<data android:mimeType="text/plain" />',
        '<data android:mimeType="text/plain" />\n                <data android:mimeType="text/html" />'
      );
      console.log('Expanded AndroidManifest.xml Share Sheet MIME types.');
    }
    if (!manifest.includes('android:scheme="simmerly"')) {
      const authDeepLinkFilter = `
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="simmerly" android:host="auth" />
            </intent-filter>
        </activity>`;
      manifest = manifest.replace('</activity>', authDeepLinkFilter);
      console.log('Patched AndroidManifest.xml with simmerly://auth deep-link support.');
    }
    if (!manifest.includes('android.permission.POST_NOTIFICATIONS')) {
      manifest = manifest.replace(
        '<application',
        '<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />\n    <uses-permission android:name="android.permission.VIBRATE" />\n\n    <application'
      );
    }
    if (!manifest.includes('.TimerReceiver')) {
      manifest = manifest.replace(
        '</application>',
        '        <receiver android:name=".TimerReceiver" android:exported="false" />\n    </application>'
      );
    }
    fs.writeFileSync(manifestPath, manifest, 'utf8');
  }

  const javaPkgDir = path.join(
    androidDir,
    'app',
    'src',
    'main',
    'java',
    'com',
    'simmerly',
    'recipes'
  );
  fs.mkdirSync(javaPkgDir, { recursive: true });

  const timerReceiverPath = path.join(javaPkgDir, 'TimerReceiver.java');
  {
    const receiverSource = `package com.simmerly.recipes;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.media.RingtoneManager;
import android.os.Build;
import androidx.core.app.NotificationCompat;

public class TimerReceiver extends BroadcastReceiver {
    public static final String CHANNEL_ID = "simmerly_kitchen_timers";

    @Override
    public void onReceive(Context context, Intent intent) {
        String label = intent.getStringExtra("label");
        if (label == null || label.trim().isEmpty()) {
            label = "Your cooking timer is finished!";
        }

        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel ch = new NotificationChannel(
                    CHANNEL_ID,
                    "Cooking Timers",
                    NotificationManager.IMPORTANCE_HIGH
            );
            ch.enableVibration(true);
            ch.setVibrationPattern(new long[]{0, 300, 150, 300, 150, 450});
            nm.createNotificationChannel(ch);
        }

        Intent openIntent = new Intent(context, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent contentIntent = PendingIntent.getActivity(
                context,
                4002,
                openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
                .setContentTitle("Timer Done")
                .setContentText(label)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setAutoCancel(true)
                .setDefaults(NotificationCompat.DEFAULT_ALL)
                .setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM))
                .setContentIntent(contentIntent);

        nm.notify(4001, builder.build());
    }
}
`;
    fs.writeFileSync(timerReceiverPath, receiverSource, 'utf8');
  }

  const mainActivityPath = path.join(javaPkgDir, 'MainActivity.java');

  {
    const javaSource = `package com.simmerly.recipes;

import android.Manifest;
import android.app.AlarmManager;
import android.app.Dialog;
import android.app.PendingIntent;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import org.json.JSONObject;
import org.json.JSONTokener;

public class MainActivity extends BridgeActivity {
    private static final int TIMER_REQ_CODE = 4001;
    private String pendingSharePayload = null;
    private String pendingAuthPayload = null;
    private String pendingClipPayload = null;

    private class SimmerlyNativeBridge {
        @JavascriptInterface
        public void openExternalUrl(String url) {
            if (url == null || url.trim().isEmpty()) return;
            runOnUiThread(() -> {
                Intent browserIntent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                browserIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(browserIntent);
            });
        }

        @JavascriptInterface
        public void scheduleTimer(long durationMs, String label) {
            if (durationMs <= 0) return;
            runOnUiThread(() -> {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    if (ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.POST_NOTIFICATIONS)
                            != PackageManager.PERMISSION_GRANTED) {
                        ActivityCompat.requestPermissions(
                                MainActivity.this,
                                new String[]{Manifest.permission.POST_NOTIFICATIONS},
                                4003
                        );
                    }
                }
                AlarmManager am = (AlarmManager) getSystemService(Context.ALARM_SERVICE);
                if (am == null) return;
                Intent intent = new Intent(MainActivity.this, TimerReceiver.class);
                intent.putExtra("label", label != null ? label : "Timer Done");
                PendingIntent pi = PendingIntent.getBroadcast(
                        MainActivity.this,
                        TIMER_REQ_CODE,
                        intent,
                        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                );
                long triggerAt = System.currentTimeMillis() + durationMs;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pi);
                } else {
                    am.set(AlarmManager.RTC_WAKEUP, triggerAt, pi);
                }
            });
        }

        @JavascriptInterface
        public void cancelTimer() {
            runOnUiThread(() -> {
                AlarmManager am = (AlarmManager) getSystemService(Context.ALARM_SERVICE);
                if (am == null) return;
                Intent intent = new Intent(MainActivity.this, TimerReceiver.class);
                PendingIntent pi = PendingIntent.getBroadcast(
                        MainActivity.this,
                        TIMER_REQ_CODE,
                        intent,
                        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                );
                am.cancel(pi);
            });
        }

        @JavascriptInterface
        public String consumePendingShare() {
            String value = pendingSharePayload;
            pendingSharePayload = null;
            return value != null ? value : "";
        }

        @JavascriptInterface
        public String consumePendingAuth() {
            String value = pendingAuthPayload;
            pendingAuthPayload = null;
            return value != null ? value : "";
        }

        @JavascriptInterface
        public String consumePendingClip() {
            String value = pendingClipPayload;
            pendingClipPayload = null;
            return value != null ? value : "";
        }

        @JavascriptInterface
        public void openClipBrowser(String targetUrl) {
            if (targetUrl == null || targetUrl.trim().isEmpty()) return;
            runOnUiThread(() -> showInAppClipDialog(targetUrl.trim()));
        }

        @JavascriptInterface
        public void silentExtractPage(String targetUrl, String reqId) {
            if (targetUrl == null || targetUrl.trim().isEmpty()) return;
            runOnUiThread(() -> runSilentPageExtract(targetUrl.trim(), reqId != null ? reqId : ""));
        }
    }

    private void runSilentPageExtract(String targetUrl, String reqId) {
        ViewGroup contentRoot = findViewById(android.R.id.content);
        if (contentRoot == null) {
            deliverSilentExtractResult(reqId, "error", targetUrl, "", "", "", "");
            return;
        }

        WebView hiddenWebView = new WebView(this);
        hiddenWebView.setVisibility(View.INVISIBLE);
        hiddenWebView.setAlpha(0f);
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(1, 1);
        contentRoot.addView(hiddenWebView, lp);

        WebSettings settings = hiddenWebView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setLoadsImagesAutomatically(false);
        settings.setBlockNetworkImage(true);
        settings.setMediaPlaybackRequiresUserGesture(true);

        Handler handler = new Handler(Looper.getMainLooper());
        AtomicBoolean finished = new AtomicBoolean(false);
        AtomicBoolean pageLoaded = new AtomicBoolean(false);
        AtomicInteger polls = new AtomicInteger(0);

        Runnable cleanupAndDeliverError = () -> {
            if (finished.compareAndSet(false, true)) {
                try {
                    hiddenWebView.stopLoading();
                    contentRoot.removeView(hiddenWebView);
                    hiddenWebView.destroy();
                } catch (Exception ignored) {
                }
                deliverSilentExtractResult(reqId, "timeout", targetUrl, "", "", "", "");
            }
        };

        String probeJs = "(function(){"
                + "var t=(document.title||'').toLowerCase();"
                + "var b=(document.body&&document.body.innerText?document.body.innerText:'').replace(/\\\\s+/g,' ').trim();"
                + "var isChallenge=/just a moment|attention required|verify you are human|performing security verification|access denied|robot/i.test(t)"
                + "||!!document.querySelector('#challenge-running,iframe[src*=\\"challenges.cloudflare.com\\"],iframe[src*=\\"recaptcha\\"],iframe[src*=\\"hcaptcha\\"]');"
                + "if(isChallenge)return JSON.stringify({status:'challenge',url:location.href});"
                + "function findR(n){if(!n||typeof n!=='object')return null;"
                + "if(Array.isArray(n)){for(var i=0;i<n.length;i++){var r=findR(n[i]);if(r)return r;}return null;}"
                + "var tp=n['@type'];if(tp==='Recipe'||(Array.isArray(tp)&&tp.some(function(x){return String(x).toLowerCase()==='recipe';})))return n;"
                + "if(n['@graph'])return findR(n['@graph']);return null;}"
                + "var ld='';var sc=document.querySelectorAll('script[type=\\"application/ld+json\\"]');"
                + "for(var i=0;i<sc.length;i++){try{var p=JSON.parse(sc[i].textContent||'');var f=findR(p);if(f&&(f.recipeIngredient||f.recipeInstructions)){ld=JSON.stringify(f);break;}}catch(e){}}"
                + "var og=document.querySelector('meta[property=\\"og:image\\"]')||document.querySelector('meta[name=\\"twitter:image\\"]');"
                + "var img=og&&og.content?og.content:'';"
                + "if(ld)return JSON.stringify({status:'ok',url:location.href,title:document.title||'',imageUrl:img,jsonLd:ld,text:''});"
                + "if(document.readyState==='complete'&&b.length>450)return JSON.stringify({status:'ok',url:location.href,title:document.title||'',imageUrl:img,jsonLd:'',text:b.slice(0,9500)});"
                + "return JSON.stringify({status:'pending'});"
                + "})()";

        final Runnable[] pollTask = new Runnable[1];
        pollTask[0] = () -> {
            if (finished.get()) return;
            int count = polls.incrementAndGet();
            if (count > 16) {
                cleanupAndDeliverError.run();
                return;
            }
            hiddenWebView.evaluateJavascript(probeJs, raw -> {
                if (finished.get()) return;
                try {
                    Object unescaped = new JSONTokener(raw).nextValue();
                    if (unescaped instanceof String && !((String) unescaped).isEmpty()) {
                        JSONObject obj = new JSONObject((String) unescaped);
                        String st = obj.optString("status", "pending");
                        if ("ok".equals(st) || "challenge".equals(st)) {
                            if (finished.compareAndSet(false, true)) {
                                handler.removeCallbacksAndMessages(null);
                                try {
                                    hiddenWebView.stopLoading();
                                    contentRoot.removeView(hiddenWebView);
                                    hiddenWebView.destroy();
                                } catch (Exception ignored) {
                                }
                                deliverSilentExtractResult(
                                        reqId,
                                        st,
                                        obj.optString("url", targetUrl),
                                        obj.optString("title", ""),
                                        obj.optString("imageUrl", ""),
                                        obj.optString("jsonLd", ""),
                                        obj.optString("text", "")
                                );
                            }
                            return;
                        }
                    }
                } catch (Exception ignored) {
                }
                if (!finished.get()) {
                    handler.postDelayed(pollTask[0], pageLoaded.get() ? 180 : 250);
                }
            });
        };

        hiddenWebView.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
                pageLoaded.set(true);
                if (!finished.get()) {
                    handler.postDelayed(pollTask[0], 100);
                }
            }
        });

        hiddenWebView.loadUrl(targetUrl);
        handler.postDelayed(pollTask[0], 350);
        handler.postDelayed(cleanupAndDeliverError, 4500);
    }

    private void deliverSilentExtractResult(
            String reqId,
            String status,
            String url,
            String title,
            String imageUrl,
            String jsonLd,
            String text
    ) {
        try {
            JSONObject payload = new JSONObject();
            payload.put("reqId", reqId);
            payload.put("status", status);
            payload.put("url", url);
            payload.put("title", title);
            payload.put("imageUrl", imageUrl);
            payload.put("jsonLd", jsonLd);
            payload.put("text", text);
            deliverEventToWebView("__SIMMERLY_SILENT_EXTRACT__", "simmerly:silent-extract", payload.toString());
        } catch (Exception ignored) {
        }
    }

    private void showInAppClipDialog(String targetUrl) {
        Dialog dialog = new Dialog(this, android.R.style.Theme_DeviceDefault_Light_NoActionBar_Fullscreen);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.parseColor("#FAF8F5"));

        ViewCompat.setOnApplyWindowInsetsListener(root, (v, windowInsets) -> {
            Insets insets = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
            );
            v.setPadding(insets.left, insets.top, insets.right, insets.bottom);
            return WindowInsetsCompat.CONSUMED;
        });

        int pad = (int) TypedValue.applyDimension(
                TypedValue.COMPLEX_UNIT_DIP, 12, getResources().getDisplayMetrics()
        );

        // Top Bar
        LinearLayout topBar = new LinearLayout(this);
        topBar.setOrientation(LinearLayout.HORIZONTAL);
        topBar.setGravity(Gravity.CENTER_VERTICAL);
        topBar.setPadding(pad, pad, pad, pad);
        topBar.setBackgroundColor(Color.parseColor("#FFFFFF"));

        Button closeBtn = new Button(this);
        closeBtn.setText("Close");
        closeBtn.setAllCaps(false);
        closeBtn.setTextColor(Color.parseColor("#44403C"));
        closeBtn.setBackgroundColor(Color.TRANSPARENT);
        closeBtn.setOnClickListener(v -> dialog.dismiss());

        TextView hostView = new TextView(this);
        String host = Uri.parse(targetUrl).getHost();
        hostView.setText(host != null ? host.replaceFirst("^www\\\\.", "") : "Recipe Page");
        hostView.setTextColor(Color.parseColor("#1C1917"));
        hostView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        hostView.setTypeface(null, Typeface.BOLD);
        hostView.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams hostParams = new LinearLayout.LayoutParams(
                0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f
        );
        hostView.setLayoutParams(hostParams);

        topBar.addView(closeBtn);
        topBar.addView(hostView);
        root.addView(topBar);

        // Real Android WebView (loads recipe site natively as a real browser)
        WebView clipWebView = new WebView(this);
        WebSettings settings = clipWebView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        clipWebView.setWebViewClient(new WebViewClient());
        LinearLayout.LayoutParams wvParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f
        );
        clipWebView.setLayoutParams(wvParams);
        clipWebView.loadUrl(targetUrl);
        root.addView(clipWebView);

        // Bottom CTA Bar
        LinearLayout bottomBar = new LinearLayout(this);
        bottomBar.setOrientation(LinearLayout.HORIZONTAL);
        bottomBar.setPadding(pad, pad, pad, pad);
        bottomBar.setBackgroundColor(Color.parseColor("#FFFFFF"));

        Button saveBtn = new Button(this);
        saveBtn.setText("Save This Recipe");
        saveBtn.setAllCaps(false);
        saveBtn.setTextColor(Color.WHITE);
        saveBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        saveBtn.setTypeface(null, Typeface.BOLD);
        saveBtn.setBackgroundColor(Color.parseColor("#E85D2A"));
        saveBtn.setLayoutParams(new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT
        ));

        saveBtn.setOnClickListener(v -> {
            saveBtn.setEnabled(false);
            saveBtn.setText("Reading recipe...");
            String extractJs = "(function(){"
                    + "function findR(n){if(!n||typeof n!=='object')return null;"
                    + "if(Array.isArray(n)){for(var i=0;i<n.length;i++){var r=findR(n[i]);if(r)return r;}return null;}"
                    + "var t=n['@type'];if(t==='Recipe'||(Array.isArray(t)&&t.some(function(x){return String(x).toLowerCase()==='recipe';})))return n;"
                    + "if(n['@graph'])return findR(n['@graph']);return null;}"
                    + "var ld='';var sc=document.querySelectorAll('script[type=\\"application/ld+json\\"]');"
                    + "for(var i=0;i<sc.length;i++){try{var p=JSON.parse(sc[i].textContent||'');var f=findR(p);if(f){ld=JSON.stringify(f);break;}}catch(e){}}"
                    + "var og=document.querySelector('meta[property=\\"og:image\\"]');"
                    + "var img=og&&og.content?og.content:'';"
                    + "var txt=(document.body&&document.body.innerText?document.body.innerText:'').replace(/\\\\s+/g,' ').trim().slice(0,10000);"
                    + "return JSON.stringify({url:location.href,title:document.title||'',imageUrl:img,jsonLd:ld,text:txt});"
                    + "})()";

            clipWebView.evaluateJavascript(extractJs, rawResult -> {
                try {
                    Object parsed = new JSONTokener(rawResult).nextValue();
                    if (parsed instanceof String && !((String) parsed).isEmpty()) {
                        pendingClipPayload = (String) parsed;
                        deliverEventToWebView("__SIMMERLY_PENDING_CLIP__", "simmerly:clip-page", (String) parsed);
                    }
                } catch (Exception ignored) {
                }
                dialog.dismiss();
            });
        });

        bottomBar.addView(saveBtn);
        root.addView(bottomBar);

        dialog.setContentView(root);
        dialog.show();
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        applySystemBarInsets();
        attachNativeBridge();
        handleIncomingIntent(getIntent());
    }

    private void applySystemBarInsets() {
        View rootView = findViewById(android.R.id.content);
        if (rootView == null) return;
        rootView.setBackgroundColor(Color.parseColor("#141210"));
        ViewCompat.setOnApplyWindowInsetsListener(rootView, (v, windowInsets) -> {
            Insets insets = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars()
                            | WindowInsetsCompat.Type.displayCutout()
                            | WindowInsetsCompat.Type.ime()
            );
            v.setPadding(insets.left, insets.top, insets.right, insets.bottom);
            return WindowInsetsCompat.CONSUMED;
        });
        ViewCompat.requestApplyInsets(rootView);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIncomingIntent(intent);
    }

    private void attachNativeBridge() {
        if (getBridge() == null) return;
        WebView webView = getBridge().getWebView();
        if (webView != null) {
            webView.addJavascriptInterface(new SimmerlyNativeBridge(), "SimmerlyNative");
        }
    }

    private String extractSharedText(Intent intent) {
        String text = intent.getStringExtra(Intent.EXTRA_TEXT);
        if (text != null && !text.trim().isEmpty()) return text.trim();

        String html = intent.getStringExtra(Intent.EXTRA_HTML_TEXT);
        if (html != null && !html.trim().isEmpty()) return html.trim();

        ClipData clip = intent.getClipData();
        if (clip != null && clip.getItemCount() > 0) {
            CharSequence cs = clip.getItemAt(0).coerceToText(this);
            if (cs != null && cs.length() > 0) return cs.toString().trim();
        }

        String subject = intent.getStringExtra(Intent.EXTRA_SUBJECT);
        if (subject != null && !subject.trim().isEmpty()) return subject.trim();
        return null;
    }

    private void handleIncomingIntent(Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        Uri data = intent.getData();

        // 1. Handle simmerly://auth Google Sign-In callback from Chrome
        if (Intent.ACTION_VIEW.equals(action) && data != null && "simmerly".equals(data.getScheme())) {
            String uriStr = data.toString();
            pendingAuthPayload = uriStr;
            deliverEventToWebView("__SIMMERLY_PENDING_AUTH__", "simmerly:auth-callback", uriStr);
            intent.setAction(null);
            return;
        }

        // 2. Handle Android Share Sheet (TikTok, YouTube, Instagram, Chrome, etc.)
        if (Intent.ACTION_SEND.equals(action)) {
            String sharedText = extractSharedText(intent);
            if (sharedText != null && !sharedText.isEmpty()) {
                pendingSharePayload = sharedText;
                deliverEventToWebView("__SIMMERLY_PENDING_SHARE__", "simmerly:share-url", sharedText);
            }
            intent.setAction(null);
        }
    }

    private void deliverEventToWebView(final String pendingVar, final String eventName, final String payload) {
        if (getBridge() == null) return;
        final WebView webView = getBridge().getWebView();
        if (webView == null) return;

        final String quoted = JSONObject.quote(payload);
        final String js = "window." + pendingVar + " = " + quoted + ";"
                + "window.dispatchEvent(new CustomEvent('" + eventName + "', { detail: " + quoted + " }));";

        // Dispatch right away for warm-start apps (cold starts pull via SimmerlyNative.consumePendingShare())
        webView.post(() -> webView.evaluateJavascript(js, null));
    }
}
`;
    fs.writeFileSync(mainActivityPath, javaSource, 'utf8');
    console.log('Patched MainActivity.java with cold-start-safe Share Sheet & OAuth bridge.');
  }

  // Ensure Gradle subprojects compile cleanly on JDK 17
  const rootGradlePath = path.join(androidDir, 'build.gradle');
  if (fs.existsSync(rootGradlePath)) {
    let gradle = fs.readFileSync(rootGradlePath, 'utf8');
    if (!gradle.includes('JavaVersion.VERSION_17')) {
      gradle += `
subprojects {
    afterEvaluate { project ->
        if (project.hasProperty('android')) {
            project.android {
                compileOptions {
                    sourceCompatibility JavaVersion.VERSION_17
                    targetCompatibility JavaVersion.VERSION_17
                }
            }
        }
    }
}
`;
      fs.writeFileSync(rootGradlePath, gradle, 'utf8');
      console.log('Patched android/build.gradle for JDK 17 compatibility.');
    }
  }
}

async function main() {
  let movedApi = false;
  let movedEnvLocal = false;
  try {
    // In --universal mode (public GitHub Release APK), temporarily hide .env.local so
    // ZERO personal Firebase keys or Vercel URLs are compiled into the APK!
    if (universalMode && fs.existsSync(envLocalPath)) {
      if (fs.existsSync(tempEnvLocalPath)) {
        fs.rmSync(tempEnvLocalPath, { force: true });
      }
      fs.renameSync(envLocalPath, tempEnvLocalPath);
      movedEnvLocal = true;
      console.log('Universal APK mode: building with zero baked-in server URL or Firebase config.');
    }

    // 1. Temporarily move Next.js API routes aside for static Capacitor export
    if (fs.existsSync(apiDir)) {
      if (fs.existsSync(tempApiDir)) {
        fs.rmSync(tempApiDir, { recursive: true, force: true });
      }
      fs.renameSync(apiDir, tempApiDir);
      movedApi = true;
    }

    // Remove stale .next types referencing moved api route
    const nextTypesDir = path.join(rootDir, '.next');
    if (fs.existsSync(nextTypesDir)) {
      fs.rmSync(nextTypesDir, { recursive: true, force: true });
    }

    // 2. Build static web bundle into out/
    const nextEnv = universalMode
      ? {
          CAPACITOR_BUILD: 'true',
          NEXT_PUBLIC_API_BASE_URL: '',
          NEXT_PUBLIC_FIREBASE_API_KEY: '',
          NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: '',
          NEXT_PUBLIC_FIREBASE_PROJECT_ID: '',
          NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: '',
          NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: '',
          NEXT_PUBLIC_FIREBASE_APP_ID: '',
        }
      : { CAPACITOR_BUILD: 'true' };
    run('npx next build', rootDir, nextEnv);
  } finally {
    // Always restore API routes and .env.local!
    if (movedApi && fs.existsSync(tempApiDir)) {
      fs.renameSync(tempApiDir, apiDir);
    }
    if (movedEnvLocal && fs.existsSync(tempEnvLocalPath)) {
      fs.renameSync(tempEnvLocalPath, envLocalPath);
    }
  }

  // 3. Add Android platform if not present, then sync Capacitor assets
  if (!fs.existsSync(androidDir)) {
    run('npx cap add android');
  }
  run('npx cap sync android');

  // 4. Patch native Share Sheet intent filter & MainActivity bridge
  patchAndroidShareIntent();

  // 5. Optionally build the debug APK via Gradle
  if (buildApk) {
    const gradlew = process.platform === 'win32' ? 'gradlew.bat' : './gradlew';
    run(`${gradlew} assembleDebug`, androidDir);
    const apkPath = path.join(
      androidDir,
      'app',
      'build',
      'outputs',
      'apk',
      'debug',
      'app-debug.apk'
    );
    if (fs.existsSync(apkPath)) {
      console.log(`\n✅ Android Debug APK built successfully:\n   ${apkPath}`);
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
