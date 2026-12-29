package com.captioncraft.studio;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.provider.DocumentsContract;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import com.getcapacitor.BridgeActivity;
import java.io.OutputStream;

public class MainActivity extends BridgeActivity {

    private ActivityResultLauncher<Intent> saveFileLauncher;
    private OutputStream activeOutputStream;
    private Uri activeOutputUri;
    private String pendingFileName = "";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        saveFileLauncher = registerForActivityResult(
            new ActivityResultContracts.StartActivityForResult(),
            result -> {
                if (result.getResultCode() == Activity.RESULT_OK && result.getData() != null) {
                    Uri uri = result.getData().getData();
                    if (uri != null) {
                        try {
                            closeActiveStream();
                            activeOutputStream = getContentResolver().openOutputStream(uri, "wt");
                            activeOutputUri = uri;
                            if (activeOutputStream != null) {
                                notifyJs("window.__captionCraftSaveReady && window.__captionCraftSaveReady(true, " + jsonString(uri.toString()) + ");");
                                return;
                            }
                        } catch (Exception e) {
                            closeActiveStream();
                            notifyJs("window.__captionCraftSaveReady && window.__captionCraftSaveReady(false, " + jsonString("Failed to open destination: " + e.getMessage()) + ");");
                            return;
                        }
                    }
                }
                closeActiveStream();
                notifyJs("window.__captionCraftSaveReady && window.__captionCraftSaveReady(false, \"cancelled\");");
            }
        );

        WebView webView = getBridge().getWebView();
        if (webView != null) {
            webView.addJavascriptInterface(new SaveBridge(), "CaptionCraftNative");
        }
    }

    private void closeActiveStream() {
        if (activeOutputStream != null) {
            try {
                activeOutputStream.flush();
            } catch (Exception ignored) {
            }
            try {
                activeOutputStream.close();
            } catch (Exception ignored) {
            }
            activeOutputStream = null;
        }
    }

    private void notifyJs(String script) {
        runOnUiThread(() -> {
            if (getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().evaluateJavascript(script, null);
            }
        });
    }

    private static String jsonString(String value) {
        if (value == null) return "\"\"";
        return "\"" + value.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", "\\n").replace("\r", "") + "\"";
    }

    public class SaveBridge {

        @JavascriptInterface
        public boolean isNativeAndroid() {
            return true;
        }

        @JavascriptInterface
        public void requestSaveLocation(String fileName, String mimeType) {
            pendingFileName = fileName != null ? fileName : "captioned-video.mp4";
            String safeMime = (mimeType != null && !mimeType.isEmpty()) ? mimeType : "application/octet-stream";

            runOnUiThread(() -> {
                closeActiveStream();
                Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType(safeMime);
                intent.putExtra(Intent.EXTRA_TITLE, pendingFileName);
                saveFileLauncher.launch(intent);
            });
        }

        @JavascriptInterface
        public boolean writeChunk(String base64Chunk) {
            if (activeOutputStream == null || base64Chunk == null) return false;
            try {
                byte[] bytes = Base64.decode(base64Chunk, Base64.DEFAULT);
                activeOutputStream.write(bytes);
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public String finishSave() {
            String resultUri = activeOutputUri != null ? activeOutputUri.toString() : "";
            closeActiveStream();
            activeOutputUri = null;
            return resultUri;
        }

        @JavascriptInterface
        public void cancelSave() {
            Uri uriToDelete = activeOutputUri;
            closeActiveStream();
            activeOutputUri = null;
            if (uriToDelete != null) {
                try {
                    DocumentsContract.deleteDocument(getContentResolver(), uriToDelete);
                } catch (Exception ignored) {
                }
            }
        }
    }

    @Override
    public void onDestroy() {
        closeActiveStream();
        super.onDestroy();
    }
}
