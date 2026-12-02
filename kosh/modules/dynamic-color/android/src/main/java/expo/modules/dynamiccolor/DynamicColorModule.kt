package expo.modules.dynamiccolor

import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// Material You: Android 12+ publishes the wallpaper-derived tonal palettes as system colour resources.
private val PALETTES = listOf("accent1", "accent2", "accent3", "neutral1", "neutral2")
private val TONES = listOf(0, 10, 50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000)

class DynamicColorModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("DynamicColor")

    /** { accent1: ["#rrggbb" × 13 for system_accent1_0 … _1000], … }, or null below Android 12. */
    Function("getTones") {
      val ctx = appContext.reactContext
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || ctx == null) return@Function null
      PALETTES.associateWith { p ->
        TONES.map { t ->
          val id = ctx.resources.getIdentifier("system_${p}_$t", "color", "android")
          String.format("#%06x", ctx.getColor(id) and 0xffffff)
        }
      }
    }
  }
}
