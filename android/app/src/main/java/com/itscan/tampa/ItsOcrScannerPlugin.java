package com.itscan.tampa;

import android.Manifest;
import android.content.Intent;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.lang.ref.WeakReference;

@CapacitorPlugin(
    name = "ItsOcrScanner",
    permissions = { @Permission(alias = "camera", strings = { Manifest.permission.CAMERA }) }
)
public class ItsOcrScannerPlugin extends Plugin {
    private static WeakReference<ItsOcrScannerPlugin> activePlugin = new WeakReference<>(null);

    @Override
    public void load() {
        activePlugin = new WeakReference<>(this);
    }

    @Override
    protected void handleOnDestroy() {
        activePlugin.clear();
        super.handleOnDestroy();
    }

    @PluginMethod
    public void start(PluginCall call) {
        if (getPermissionState("camera") != PermissionState.GRANTED) {
            requestPermissionForAlias("camera", call, "cameraPermissionCallback");
            return;
        }
        openScanner(call);
    }

    @PermissionCallback
    public void cameraPermissionCallback(PluginCall call) {
        if (getPermissionState("camera") == PermissionState.GRANTED) {
            openScanner(call);
        } else {
            call.reject("Camera permission is required to scan ITS numbers.", "CAMERA_PERMISSION_DENIED");
        }
    }

    private void openScanner(PluginCall call) {
        Intent intent = new Intent(getContext(), OcrScannerActivity.class);
        getActivity().startActivity(intent);
        call.resolve();
    }

    @PluginMethod
    public void stop(PluginCall call) {
        OcrScannerActivity activity = OcrScannerActivity.getActiveInstance();
        if (activity != null) {
            activity.runOnUiThread(activity::finish);
        }
        call.resolve();
    }

    @PluginMethod
    public void setLookupResult(PluginCall call) {
        OcrScannerActivity activity = OcrScannerActivity.getActiveInstance();
        if (activity == null) {
            call.reject("OCR scanner is not open.");
            return;
        }
        String itsnumber = call.getString("itsnumber", "");
        String name = call.getString("name", "");
        activity.runOnUiThread(() -> activity.showLookupResult(itsnumber, name));
        call.resolve();
    }

    @PluginMethod
    public void setSubmissionResult(PluginCall call) {
        OcrScannerActivity activity = OcrScannerActivity.getActiveInstance();
        if (activity == null) {
            call.resolve();
            return;
        }
        boolean success = Boolean.TRUE.equals(call.getBoolean("success", false));
        String message = call.getString("message", success ? "Submission saved." : "Submission failed.");
        activity.runOnUiThread(() -> activity.showSubmissionResult(success, message));
        call.resolve();
    }

    static void emitNumberConfirmed(String itsnumber) {
        ItsOcrScannerPlugin plugin = activePlugin.get();
        if (plugin == null) return;
        JSObject data = new JSObject();
        data.put("itsnumber", itsnumber);
        plugin.notifyListeners("numberConfirmed", data);
    }

    static void emitSubmitRequested(String itsnumber, String submittedName) {
        ItsOcrScannerPlugin plugin = activePlugin.get();
        if (plugin == null) return;
        JSObject data = new JSObject();
        data.put("itsnumber", itsnumber);
        data.put("submittedName", submittedName);
        plugin.notifyListeners("submitRequested", data);
    }

    static void emitClosed() {
        ItsOcrScannerPlugin plugin = activePlugin.get();
        if (plugin != null) plugin.notifyListeners("scannerClosed", new JSObject(), true);
    }

    static void emitResumed() {
        ItsOcrScannerPlugin plugin = activePlugin.get();
        if (plugin != null) plugin.notifyListeners("scannerResumed", new JSObject());
    }

    static void emitError(String message) {
        ItsOcrScannerPlugin plugin = activePlugin.get();
        if (plugin == null) return;
        JSObject data = new JSObject();
        data.put("message", message);
        plugin.notifyListeners("scannerError", data);
    }
}
