plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.plugin.compose")
}

// 로컬 서버로 시험할 때: ./gradlew installDebug -Pbriefo.baseUrl=http://localhost:3000 (adb reverse tcp:3000 tcp:3000)
val baseUrl = providers.gradleProperty("briefo.baseUrl").getOrElse("https://briefo-js.vercel.app")

android {
    namespace = "app.briefo.android"
    compileSdk = 37

    defaultConfig {
        applicationId = "app.briefo.android"
        minSdk = 26
        targetSdk = 37
        versionCode = 1
        versionName = "1.0"
        buildConfigField("String", "BASE_URL", "\"https://briefo-js.vercel.app\"")
    }

    buildTypes {
        debug {
            buildConfigField("String", "BASE_URL", "\"$baseUrl\"")
        }
    }

    buildFeatures {
        buildConfig = true
        compose = true
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.20.0")
    implementation("androidx.glance:glance-appwidget:1.2.0")
    implementation("androidx.work:work-runtime:2.12.0")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20250517")
}
