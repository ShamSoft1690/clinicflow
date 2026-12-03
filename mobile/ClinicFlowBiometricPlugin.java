package com.shamsoft.clinicflow;

import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.security.crypto.EncryptedSharedPreferences;
import androidx.security.crypto.MasterKey;
import android.content.SharedPreferences;
import androidx.fragment.app.FragmentActivity;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.concurrent.Executor;

@CapacitorPlugin(name = "ClinicFlowBiometric")
public class ClinicFlowBiometricPlugin extends Plugin {
    private static final String PREFS = "clinicflow_biometric";
    private static final String ENABLED = "enabled";
    private static final String REFRESH_TOKEN = "refresh_token";

    private SharedPreferences securePrefs() throws Exception {
        MasterKey key = new MasterKey.Builder(getContext())
            .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
            .build();
        return EncryptedSharedPreferences.create(
            getContext(), "clinicflow_biometric_secure", key,
            EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
            EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
        );
    }
    // BIOMETRIC_WEAK includes strong biometrics and avoids an invalid STRONG|WEAK mask.
    private static final int AUTHENTICATORS = BiometricManager.Authenticators.BIOMETRIC_WEAK;

    @PluginMethod
    public void availability(PluginCall call) {
        try {
            int result = BiometricManager.from(getContext()).canAuthenticate(AUTHENTICATORS);
            JSObject out = new JSObject();
            out.put("available", result == BiometricManager.BIOMETRIC_SUCCESS);
            out.put("reason", result == BiometricManager.BIOMETRIC_SUCCESS ? "" : reason(result));
            out.put("enabled", getContext().getSharedPreferences(PREFS, 0).getBoolean(ENABLED, false));
            call.resolve(out);
        } catch (RuntimeException e) {
            call.reject("Could not check biometric availability. Use your password to sign in.", e);
        }
    }

    @PluginMethod
    public void setEnabled(PluginCall call) {
        boolean enabled = call.getBoolean("enabled", false);
        getContext().getSharedPreferences(PREFS, 0).edit().putBoolean(ENABLED, enabled).apply();
        if (!enabled) { try { securePrefs().edit().remove(REFRESH_TOKEN).apply(); } catch (Exception ignored) { } }
        JSObject out = new JSObject();
        out.put("enabled", enabled);
        call.resolve(out);
    }


    @PluginMethod
    public void saveRefreshToken(PluginCall call) {
        try {
            boolean enabled = getContext().getSharedPreferences(PREFS, 0).getBoolean(ENABLED, false);
            String token = call.getString("refreshToken", "");
            if (!enabled) { call.reject("Enable biometric login before saving this session."); return; }
            if (token == null || token.trim().isEmpty()) { call.reject("No active session token is available."); return; }
            securePrefs().edit().putString(REFRESH_TOKEN, token).apply();
            JSObject out = new JSObject(); out.put("saved", true); call.resolve(out);
        } catch (Exception e) { call.reject("Could not securely save biometric sign-in.", e); }
    }

    @PluginMethod
    public void getRefreshToken(PluginCall call) {
        try {
            String token = securePrefs().getString(REFRESH_TOKEN, "");
            JSObject out = new JSObject(); out.put("refreshToken", token); call.resolve(out);
        } catch (Exception e) { call.reject("Could not read the secure biometric sign-in.", e); }
    }

    @PluginMethod
    public void clearRefreshToken(PluginCall call) {
        try {
            securePrefs().edit().remove(REFRESH_TOKEN).apply();
            JSObject out = new JSObject(); out.put("cleared", true); call.resolve(out);
        } catch (Exception e) { call.reject("Could not clear the saved biometric sign-in.", e); }
    }

    @PluginMethod
    public void authenticate(PluginCall call) {
        try {
            if (!(getActivity() instanceof FragmentActivity)) {
                call.reject("Biometric authentication is not supported on this device.");
                return;
            }
            int can = BiometricManager.from(getContext()).canAuthenticate(AUTHENTICATORS);
            if (can != BiometricManager.BIOMETRIC_SUCCESS) {
                call.reject(reason(can));
                return;
            }
            Executor executor = ContextCompat.getMainExecutor(getContext());
            BiometricPrompt prompt = new BiometricPrompt((FragmentActivity)getActivity(), executor, new BiometricPrompt.AuthenticationCallback() {
                @Override public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                    JSObject out = new JSObject();
                    out.put("authenticated", true);
                    call.resolve(out);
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
                .setAllowedAuthenticators(AUTHENTICATORS)
                .build();
            prompt.authenticate(info);
        } catch (RuntimeException e) {
            call.reject("Biometric verification could not start. Use your password instead.", e);
        }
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