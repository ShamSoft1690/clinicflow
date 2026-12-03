package com.shamsoft.clinicflow;

import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.FragmentActivity;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.concurrent.Executor;

@CapacitorPlugin(name = "ClinicFlowBiometric")
public class ClinicFlowBiometricPlugin extends Plugin {
    private static final String PREFS = "clinicflow_biometric";
    private static final String ENABLED = "enabled";

    @PluginMethod
    public void availability(PluginCall call) {
        int result = new BiometricManager.from(getContext()).canAuthenticate(
            BiometricManager.Authenticators.BIOMETRIC_STRONG | BiometricManager.Authenticators.BIOMETRIC_WEAK
        );
        JSObject out = new JSObject();
        out.put("available", result == BiometricManager.BIOMETRIC_SUCCESS);
        out.put("reason", reason(result));
        out.put("enabled", getContext().getSharedPreferences(PREFS, 0).getBoolean(ENABLED, false));
        call.resolve(out);
    }

    @PluginMethod
    public void setEnabled(PluginCall call) {
        boolean enabled = call.getBoolean("enabled", false);
        getContext().getSharedPreferences(PREFS, 0).edit().putBoolean(ENABLED, enabled).apply();
        JSObject out = new JSObject();
        out.put("enabled", enabled);
        call.resolve(out);
    }

    @PluginMethod
    public void authenticate(PluginCall call) {
        if (!(getActivity() instanceof FragmentActivity)) {
            call.reject("Biometric authentication is not supported on this device.");
            return;
        }
        BiometricManager manager = BiometricManager.from(getContext());
        int can = manager.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG | BiometricManager.Authenticators.BIOMETRIC_WEAK);
        if (can != BiometricManager.BIOMETRIC_SUCCESS) {
            call.reject(reason(can));
            return;
        }
        Executor executor = ContextCompat.getMainExecutor(getContext());
        BiometricPrompt prompt = new BiometricPrompt((FragmentActivity)getActivity(), executor, new BiometricPrompt.AuthenticationCallback() {
            @Override public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                JSObject out = new JSObject(); out.put("authenticated", true); call.resolve(out);
            }
            @Override public void onAuthenticationError(int code, CharSequence message) {
                call.reject(message == null ? "Biometric authentication cancelled." : message.toString());
            }
            @Override public void onAuthenticationFailed() { }
        });
        BiometricPrompt.PromptInfo info = new BiometricPrompt.PromptInfo.Builder()
            .setTitle("Unlock ClinicFlow")
            .setSubtitle("Verify your identity to continue")
            .setNegativeButtonText("Cancel")
            .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG | BiometricManager.Authenticators.BIOMETRIC_WEAK)
            .build();
        prompt.authenticate(info);
    }

    private String reason(int code) {
        switch (code) {
            case BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE: return "This device has no biometric sensor.";
            case BiometricManager.BIOMETRIC_ERROR_HW_UNAVAILABLE: return "The biometric sensor is temporarily unavailable.";
            case BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED: return "Set up a fingerprint or face lock in Android Settings first.";
            case BiometricManager.BIOMETRIC_ERROR_SECURITY_UPDATE_REQUIRED: return "Update Android security before using biometrics.";
            case BiometricManager.BIOMETRIC_ERROR_UNSUPPORTED: return "This device does not support biometric authentication.";
            default: return "Biometric authentication is unavailable.";
        }
    }
}