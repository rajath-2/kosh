package expo.modules.appupdater

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

// Hands a downloaded APK to Android's package installer. Android itself rejects an APK signed with a different key.
class AppUpdaterModule : Module() {
  private val ctx get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("AppUpdater")

    // Before Android 8 "unknown sources" is one system switch the installer itself asks about.
    Function("canInstall") { Build.VERSION.SDK_INT < Build.VERSION_CODES.O || ctx.packageManager.canRequestPackageInstalls() }

    Function("openInstallSettings") {
      ctx.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${ctx.packageName}"))
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    Function("install") { path: String ->
      // expo-file-system's provider already shares the cache dir.
      val uri = FileProvider.getUriForFile(ctx, "${ctx.packageName}.FileSystemFileProvider", File(path))
      ctx.startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive")
        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK))
    }
  }
}
