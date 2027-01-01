import org.jetbrains.kotlin.gradle.dsl.JvmTarget
plugins { id("com.android.application"); id("org.jetbrains.kotlin.android") }
val ver = Regex("\"version\": \"([0-9.]+)\"").find(file("../../web/package.json").readText())!!.groupValues[1]
android {
    namespace = "cz.jakub.ellalive"; compileSdk = 36
    defaultConfig { applicationId = "cz.jakub.ellalive"; minSdk = 26; targetSdk = 35; versionCode = ver.split(".").fold(0) { a, x -> a * 100 + x.toInt() }; versionName = ver }
    buildTypes { release { isMinifyEnabled = true; proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard.pro"); signingConfig = signingConfigs.getByName("debug") } }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    lint { abortOnError = false; checkReleaseBuilds = false }
}
kotlin { compilerOptions { jvmTarget.set(JvmTarget.JVM_17) } }
// the web part is the same for Android and Mac
val web by tasks.registering(Sync::class) { from("../../web/dist"); into("src/main/assets/www") }
tasks.named("preBuild") { dependsOn(web) }
dependencies { implementation("androidx.webkit:webkit:1.14.0"); implementation("androidx.work:work-runtime:2.10.5"); implementation("com.squareup.okhttp3:okhttp:4.12.0") }
