plugins {
    alias(libs.plugins.application)
    alias(libs.plugins.compose)
}
val keys = file(System.getenv("SIGNING_DIR") ?: "../../../.private/signing")
android {
    sourceSets.getByName("main").assets.srcDir("../../admin/public/cast")
    namespace = "com.instasnap.film"
    compileSdk = 37
    buildToolsVersion = "36.0.0"
    defaultConfig {
        applicationId = "com.instasnap.film"
        minSdk = 29
        targetSdk = 37
        versionCode = providers.environmentVariable("VERSION_CODE").orElse("2").get().toInt()
        versionName = providers.environmentVariable("VERSION_NAME").orElse("4.0.dev.${versionCode!!}").get()
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }
    signingConfigs {
        if (keys.resolve("film.p12").exists()) create("film") {
            storeFile = keys.resolve("film.p12")
            storePassword = keys.resolve("password").readText().trim()
            keyAlias = "instasnap"
            keyPassword = storePassword
        }
    }
    buildTypes { release { signingConfig = signingConfigs.findByName("film") } }
    flavorDimensions += "authority"
    productFlavors {
        create("cloud") {
            dimension = "authority"
            buildConfigField("String","AUTHORITY","\"https://instasnap.m08studios.in\"")
        }
        create("set") {
            dimension = "authority"; applicationIdSuffix = ".set"
            val setHost = providers.environmentVariable("SET_HOST").orNull ?: file("../../../.private/tls/host").takeIf { it.exists() }?.readText()?.trim() ?: "localhost"
            require(setHost.matches(Regex("[a-zA-Z0-9.-]+")))
            buildConfigField("String","AUTHORITY","\"https://$setHost:8443\"")
        }
    }
    buildFeatures { compose = true; buildConfig = true }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
}
dependencyLocking { lockAllConfigurations() }
dependencies {
    implementation(platform("androidx.compose:compose-bom:${libs.versions.compose.get()}"))
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended:1.7.8")
    implementation("androidx.activity:activity-compose:1.11.0")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.9.4")
    implementation("androidx.work:work-runtime-ktx:2.10.5")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    implementation("com.google.firebase:firebase-messaging:25.0.1")
    listOf("camera2","lifecycle","video","view").forEach {
        implementation("androidx.camera:camera-$it:${libs.versions.camera.get()}")
    }
    listOf("exoplayer","ui","transformer","effect").forEach {
        implementation("androidx.media3:media3-$it:${libs.versions.media.get()}")
    }
    testImplementation("junit:junit:4.13.2")
    androidTestImplementation(platform("androidx.compose:compose-bom:${libs.versions.compose.get()}"))
    androidTestImplementation("androidx.compose.ui:ui-test-junit4")
    androidTestImplementation("androidx.test.ext:junit:1.3.0")
    androidTestImplementation("androidx.test.espresso:espresso-core:3.7.0")
    debugImplementation("androidx.compose.ui:ui-test-manifest")
}
