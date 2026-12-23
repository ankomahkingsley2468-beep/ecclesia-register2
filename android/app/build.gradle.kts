plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
    id("com.google.devtools.ksp")
}

if (file("google-services.json").exists()) {
    apply(plugin = "com.google.gms.google-services")
}

android {
    namespace = "org.ecclesiaregister.app"
    compileSdk = 35

    // Produce smaller device-specific APKs instead of shipping all native ABIs to every user.
    splits {
        abi {
            isEnable = true
            reset()
            include("arm64-v8a", "armeabi-v7a", "x86_64")
            isUniversalApk = false
        }
    }

    defaultConfig {
        applicationId = "org.ecclesiaregister.app"
        minSdk = 24
        targetSdk = 35
        versionCode = 8
        versionName = "1.0.7"
        // ABI selection is controlled by the splits.abi block below.
        externalNativeBuild { cmake { cppFlags += listOf("-std=c++17") } }

        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        val apiBaseUrl = (
            (project.findProperty("API_BASE_URL") as? String)?.takeIf { it.isNotBlank() }
                ?: System.getenv("API_BASE_URL")?.takeIf { it.isNotBlank() }
                ?: "https://ecclesia-register-api.onrender.com"
            ).trim().trimEnd('/')
        buildConfigField("String", "API_BASE_URL", "\"$apiBaseUrl\"")
    }

    signingConfigs {
        create("release") {
            val keystorePath = System.getenv("ANDROID_KEYSTORE_PATH")
            if (!keystorePath.isNullOrBlank()) {
                val resolved = listOf(file(keystorePath), rootProject.file(keystorePath)).firstOrNull { it.exists() }
                if (resolved != null) {
                    storeFile = resolved
                }
                storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
                keyAlias = System.getenv("ANDROID_KEY_ALIAS")
                keyPassword = System.getenv("ANDROID_KEY_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            val releaseSigning = signingConfigs.getByName("release")
            if (releaseSigning.storeFile?.exists() == true) {
                signingConfig = releaseSigning
            }
        }
    }

    externalNativeBuild {
        cmake {
            path = file("src/main/cpp/CMakeLists.txt")
            version = "3.22.1"
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
    buildFeatures {
        compose = true
        buildConfig = true
    }
}

val sherpaOnnxAar = file("libs/sherpa-onnx-v1.13.8.aar")
if (!sherpaOnnxAar.isFile) {
    throw GradleException("Missing pinned sherpa-onnx AAR. Run bash scripts/build-sherpa-onnx-android-aar.sh android/app/libs/sherpa-onnx-v1.13.8.aar first.")
}

dependencies {
    implementation(files(sherpaOnnxAar))
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.media:media:1.7.0")
    implementation("androidx.webkit:webkit:1.12.1")
    implementation("androidx.activity:activity-compose:1.9.2")
    implementation("androidx.compose.material3:material3:1.3.0")
    implementation("androidx.room:room-runtime:2.6.1")
    implementation("androidx.room:room-ktx:2.6.1")
    ksp("androidx.room:room-compiler:2.6.1")
    implementation("androidx.work:work-runtime-ktx:2.9.1")
    implementation("androidx.camera:camera-camera2:1.3.4")
    implementation("androidx.camera:camera-lifecycle:1.3.4")
    implementation("com.google.mlkit:barcode-scanning:17.3.0")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    implementation("org.apache.commons:commons-compress:1.27.1")
    implementation(platform("com.google.firebase:firebase-bom:33.5.1"))
    implementation("com.google.firebase:firebase-messaging-ktx")
}
