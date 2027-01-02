package pt.fafrancisco.houseapp.lab;

import android.app.Activity;
import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.os.Build;
import android.os.CancellationSignal;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import com.facebook.react.ReactPackage;
import com.facebook.react.bridge.*;
import com.facebook.react.uimanager.ViewManager;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.security.spec.ECGenParameterSpec;
import java.util.*;

public final class DeviceKeys implements ReactPackage {
  public List<NativeModule> createNativeModules(ReactApplicationContext ctx) {
    return Collections.singletonList(new Signing(ctx));
  }
  public List<ViewManager> createViewManagers(ReactApplicationContext ctx) {
    return Collections.emptyList();
  }

  public static final class Signing extends ReactContextBaseJavaModule {
    Signing(ReactApplicationContext ctx) { super(ctx); }
    @Override public String getName() { return "LabDeviceKeys"; }
    private String alias(String scope) {
      if (Build.VERSION.SDK_INT < 30 || !scope.matches("[0-9a-f]{64}")) throw new IllegalArgumentException();
      return "lab.device.v2." + scope;
    }
    private KeyStore store() throws Exception {
      KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
      ks.load(null);
      return ks;
    }
    @ReactMethod public synchronized void identify(String scope, Promise result) {
      try {
        String name = alias(scope);
        KeyStore ks = store();
        if (!ks.containsAlias(name)) {
          KeyPairGenerator generator = KeyPairGenerator.getInstance("EC", "AndroidKeyStore");
          generator.initialize(new KeyGenParameterSpec.Builder(name, KeyProperties.PURPOSE_SIGN)
            .setAlgorithmParameterSpec(new ECGenParameterSpec("secp256r1"))
            .setDigests(KeyProperties.DIGEST_SHA256)
            .setUserAuthenticationRequired(true)
            .setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG)
            .setInvalidatedByBiometricEnrollment(true).build());
          generator.generateKeyPair();
        }
        result.resolve(Base64.encodeToString(ks.getCertificate(name).getPublicKey().getEncoded(), Base64.NO_WRAP));
      } catch (Exception e) { result.reject("device","Biometria forte indisponível"); }
    }
    @ReactMethod public synchronized void erase(String scope, Promise result) {
      try { store().deleteEntry(alias(scope)); result.resolve(true); }
      catch(Exception e) { result.reject("device","Não foi possível remover a chave"); }
    }
    @ReactMethod public void sign(String scope, String payload, String reason, Promise result) {
      try {
        Activity a = getReactApplicationContext().getCurrentActivity();
        Signature signer = Signature.getInstance("SHA256withECDSA");
        signer.initSign((PrivateKey)store().getKey(alias(scope),null));
        if (a == null || payload.length()>2048) throw new IllegalStateException();
        a.runOnUiThread(() -> {
          try {
            BiometricPrompt prompt = new BiometricPrompt.Builder(a)
              .setTitle("A Minha Casa · Bancos")
              .setSubtitle(reason)
              .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG)
              .setNegativeButton("Cancelar",a.getMainExecutor(),(d,w)->result.reject("cancel","Cancelado"))
              .build();
            prompt.authenticate(new BiometricPrompt.CryptoObject(signer),new CancellationSignal(),
              a.getMainExecutor(),new BiometricPrompt.AuthenticationCallback(){
                @Override public void onAuthenticationError(int code, CharSequence msg) {
                  result.reject("cancel","Autenticação interrompida");
                }
                @Override public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult auth) {
                  try {
                    Signature signed = auth.getCryptoObject().getSignature();
                    signed.update(payload.getBytes(StandardCharsets.UTF_8));
                    result.resolve(Base64.encodeToString(signed.sign(),Base64.NO_WRAP));
                  } catch(Exception e) { result.reject("device","Assinatura recusada"); }
                }
              });
          } catch(Exception e) { result.reject("device","Biometria indisponível"); }
        });
      } catch(Exception e) { result.reject("device","Verifica a chave e a biometria"); }
    }
  }
}
