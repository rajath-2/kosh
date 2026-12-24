package expo.modules.smsinbox

import android.provider.Telephony.Sms
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// Reads bank SMS already on the phone. Android filters by sender, so personal messages never reach the app.
class SmsInboxModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("SmsInbox")

    /** Received SMS since `sinceMs` whose sender contains one of `senders`, oldest first. */
    AsyncFunction("read") { sinceMs: Double, senders: List<String> ->
      val ctx = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      val out = mutableListOf<Map<String, Any>>()
      if (senders.isNotEmpty()) {
        val where = "${Sms.DATE} >= ? AND (${senders.joinToString(" OR ") { "${Sms.ADDRESS} LIKE ?" }})"
        val args = arrayOf(sinceMs.toLong().toString()) + senders.map { "%$it%" }
        ctx.contentResolver.query(Sms.Inbox.CONTENT_URI, arrayOf(Sms.ADDRESS, Sms.BODY, Sms.DATE), where, args, "${Sms.DATE} ASC")?.use { c ->
          while (c.moveToNext()) {
            out.add(mapOf("sender" to (c.getString(0) ?: ""), "body" to (c.getString(1) ?: ""), "date" to c.getLong(2).toDouble()))
          }
        }
      }
      out
    }

    /**
     * Names of business senders whose SMS since `sinceMs` mention money moving, latest first, for the user to pick their
     * bank from. Only names are returned: no message text, and never a phone number.
     */
    AsyncFunction("moneySenders") { sinceMs: Double ->
      val ctx = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      val out = linkedSetOf<String>()
      val where = "${Sms.DATE} >= ? AND (${Sms.BODY} LIKE '%debited%' OR ${Sms.BODY} LIKE '%credited%' OR ${Sms.BODY} LIKE '%spent%')"
      ctx.contentResolver.query(Sms.Inbox.CONTENT_URI, arrayOf(Sms.ADDRESS), where, arrayOf(sinceMs.toLong().toString()), "${Sms.DATE} DESC")?.use { c ->
        while (c.moveToNext()) c.getString(0)?.takeIf { BUSINESS_SENDER.matches(it) }?.let { out.add(it) }
      }
      out.toList()
    }
  }

  companion object {
    // "AD-ABCBNK-S" or "ABCBNK"; "-P" is a promotional route, which banks don't use for transactions.
    private val BUSINESS_SENDER = Regex("(?:[A-Z]{2}-)?(?=[A-Z0-9]*[A-Z]{3})[A-Z0-9]{4,}(?:-[STG])?")
  }
}
