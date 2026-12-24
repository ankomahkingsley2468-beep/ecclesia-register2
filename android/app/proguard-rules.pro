# ProGuard / R8 Keep Rules for Ecclesia Register (org.ecclesiaregister.app)

# Preserve Room entities, DAOs, and generated database classes
-keep class * extends androidx.room.RoomDatabase
-keep @androidx.room.Entity class *
-keep class org.ecclesiaregister.app.** { *; }

# Firebase Cloud Messaging & Google Play Services
-keepattributes Signature,InnerClasses,EnclosingMethod
-keepclassmembers class * {
    @com.google.firebase.messaging.FirebaseMessagingService *;
}
-dontwarn com.google.firebase.**
-dontwarn com.google.android.gms.**

# OkHttp3 & Conscrypt / Kotlin Coroutines
-dontwarn okhttp3.**
-dontwarn okio.**
-dontwarn javax.annotation.**
-dontwarn org.conscrypt.**
-dontwarn org.bouncycastle.**
-dontwarn org.openjsse.**

# Preserve the JNI entry point used by the native Whisper.cpp bridge.
-keep class org.ecclesiaregister.app.SpeechNativeBridge { *; }

# sherpa-onnx native code looks up these classes and fields by name; R8 must not rename them.
-keep class com.k2fsa.sherpa.onnx.** { *; }
