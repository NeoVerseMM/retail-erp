import java.io.FileInputStream
import java.util.Properties
import org.gradle.api.GradleException

plugins {
    id("com.android.application")
    // The Flutter Gradle Plugin must be applied after the Android and Kotlin Gradle plugins.
    id("dev.flutter.flutter-gradle-plugin")
}

val keystorePropertiesFile = rootProject.file("key.properties")
val keystoreProperties = Properties().apply {
    if (keystorePropertiesFile.isFile) {
        FileInputStream(keystorePropertiesFile).use { load(it) }
    }
}

fun resolveSigningValue(envName: String, propertyName: String): String? =
    providers.environmentVariable(envName).orNull?.trim()?.takeIf { it.isNotEmpty() }
        ?: keystoreProperties.getProperty(propertyName)?.trim()?.takeIf { it.isNotEmpty() }

val releaseKeystorePath = resolveSigningValue("ANDROID_KEYSTORE_PATH", "storeFile")
val releaseKeystorePassword = resolveSigningValue("ANDROID_KEYSTORE_PASSWORD", "storePassword")
val releaseKeyAlias = resolveSigningValue("ANDROID_KEY_ALIAS", "keyAlias")
val releaseKeyPassword = resolveSigningValue("ANDROID_KEY_PASSWORD", "keyPassword")
val releaseKeystoreFile = releaseKeystorePath?.let { rootProject.file(it) }

val signingInputs = mapOf(
    "ANDROID_KEYSTORE_PATH / storeFile" to releaseKeystorePath,
    "ANDROID_KEYSTORE_PASSWORD / storePassword" to releaseKeystorePassword,
    "ANDROID_KEY_ALIAS / keyAlias" to releaseKeyAlias,
    "ANDROID_KEY_PASSWORD / keyPassword" to releaseKeyPassword,
)
val missingSigningInputs = signingInputs.filterValues { it == null }.keys
val hasAnyReleaseSigning = signingInputs.values.any { it != null }
val hasCompleteReleaseSigning =
    missingSigningInputs.isEmpty() && releaseKeystoreFile != null && releaseKeystoreFile.isFile

val isCi =
    providers.environmentVariable("CI").orNull?.trim()?.let {
        it.equals("true", ignoreCase = true) || it == "1"
    } == true
val requireReleaseSigning =
    isCi ||
        providers.gradleProperty("requireReleaseSigning")
            .orNull
            ?.trim()
            ?.equals("true", ignoreCase = true) == true
val allowDebugReleaseSigning =
    providers.gradleProperty("allowDebugReleaseSigning")
        .orNull
        ?.trim()
        ?.equals("true", ignoreCase = true) == true

val configuredApplicationId =
    providers.gradleProperty("appApplicationId")
        .orNull
        ?.trim()
        ?.takeIf { it.isNotEmpty() }
        ?: "com.retailerp.retail_erp_mobile"

val releaseSigningError: String? =
    when {
        hasCompleteReleaseSigning -> null
        hasAnyReleaseSigning && missingSigningInputs.isNotEmpty() ->
            "Incomplete Android release signing configuration. Missing: ${missingSigningInputs.joinToString(", ")}. " +
                "Configure apps/mobile/android/key.properties (see key.properties.example) or set all four " +
                "ANDROID_KEYSTORE_PATH, ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_ALIAS, and ANDROID_KEY_PASSWORD environment variables."
        hasAnyReleaseSigning && (releaseKeystoreFile == null || !releaseKeystoreFile.isFile) ->
            "Android release keystore file was not found at '${releaseKeystoreFile?.path ?: "<unset>"}'. " +
                "Verify ANDROID_KEYSTORE_PATH or storeFile in apps/mobile/android/key.properties."
        else ->
            "Android release signing credentials are required when CI=true or -PrequireReleaseSigning=true. " +
                "Configure apps/mobile/android/key.properties (see key.properties.example) or set " +
                "ANDROID_KEYSTORE_PATH, ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_ALIAS, and ANDROID_KEY_PASSWORD."
    }

val appProjectPath = project.path
val releaseTaskPattern =
    Regex("^(assemble|bundle|package|sign|publish|validateSigning).*Release.*$")

if (releaseSigningError != null && (requireReleaseSigning || hasAnyReleaseSigning)) {
    gradle.taskGraph.whenReady {
        val runningReleaseTask = allTasks.any { task ->
            task.path.startsWith("$appProjectPath:") && releaseTaskPattern.matches(task.name)
        }
        if (runningReleaseTask) {
            throw GradleException(releaseSigningError)
        }
    }
}

android {
    namespace = "com.retailerp.retail_erp_mobile"
    compileSdk = flutter.compileSdkVersion
    ndkVersion = flutter.ndkVersion

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    defaultConfig {
        // Override with `-PappApplicationId=<com.example.app>` for white-label builds.
        applicationId = configuredApplicationId
        // You can update the following values to match your application needs.
        // For more information, see: https://flutter.dev/to/review-gradle-config.
        minSdk = flutter.minSdkVersion
        targetSdk = flutter.targetSdkVersion
        // Uses the version code from pubspec.yaml. When using split APKs, 1000 * ABI_VERSION
        // is added automatically by Flutter. (https://developer.android.com/studio/build/configure-apk-splits#configure-APK-versions)
        // You can force using the value of versionCode by specifying the `-P force-version-code-ignoring-abi=true`
        // flag during build.
        versionCode = flutter.versionCode
        versionName = flutter.versionName
    }

    if (hasCompleteReleaseSigning) {
        signingConfigs {
            create("release") {
                storeFile = releaseKeystoreFile
                storePassword = releaseKeystorePassword
                keyAlias = releaseKeyAlias
                keyPassword = releaseKeyPassword
            }
        }
    }

    buildTypes {
        release {
            // Release builds use the configured release keystore when present.
            // Without credentials, CI and `-PrequireReleaseSigning=true` fail closed,
            // while local builds produce unsigned artifacts unless `-PallowDebugReleaseSigning=true` is passed.
            signingConfig =
                when {
                    hasCompleteReleaseSigning -> signingConfigs.getByName("release")
                    allowDebugReleaseSigning && !requireReleaseSigning ->
                        signingConfigs.getByName("debug")
                    else -> null
                }
        }
    }
}

kotlin {
    compilerOptions {
        jvmTarget = org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17
    }
}

flutter {
    source = "../.."
}
