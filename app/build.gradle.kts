import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// The release key is never in the repo. It arrives as signing.properties locally, or as
// KEYSTORE_FILE / KEYSTORE_PASSWORD / KEY_ALIAS / KEY_PASSWORD on CI, and this file only reads
// whichever one is there. With neither, the build still produces an APK, just an unsigned one.
val signProps = Properties().apply {
    val f = rootProject.file("signing.properties")
    if (f.exists()) f.inputStream().use { load(it) }
}
val storePath: String? = signProps.getProperty("storeFile") ?: System.getenv("KEYSTORE_FILE")
val storePass: String? = signProps.getProperty("storePassword") ?: System.getenv("KEYSTORE_PASSWORD")
val aliasName: String? = signProps.getProperty("keyAlias") ?: System.getenv("KEY_ALIAS")
val keyPass: String? = signProps.getProperty("keyPassword") ?: System.getenv("KEY_PASSWORD")
val hasKey = storePath != null && File(storePath).exists()

android {
    namespace = "ai.nufena.app"
    compileSdk = 34

    defaultConfig {
        applicationId = "ai.nufena.app"
        minSdk = 24
        targetSdk = 33
        versionCode = 2
        versionName = "2.0.0"
    }

    signingConfigs {
        if (hasKey) {
            create("release") {
                storeFile = File(storePath!!)
                storePassword = storePass
                keyAlias = aliasName
                keyPassword = keyPass
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            if (hasKey) signingConfig = signingConfigs.getByName("release")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    // Nothing. The screens are drawn with the platform widgets and the network is
    // HttpURLConnection, so there is no third-party runtime inside the app.
}
