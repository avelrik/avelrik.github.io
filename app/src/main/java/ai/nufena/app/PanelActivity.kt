package ai.nufena.app

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.widget.LinearLayout
import android.widget.TextView
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * The lists the account keeps: its chats, the files its runs left behind, and the vault of
 * sign-ins. One screen, three shapes, all of them read from the same worker the site reads.
 */
class PanelActivity : Activity() {

    private lateinit var store: Store
    private lateinit var rows: LinearLayout
    private lateinit var hint: TextView
    private lateinit var titleView: TextView
    private lateinit var footer: TextView
    private var mode = "chats"

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_panel)
        store = Store(this)
        rows = findViewById(R.id.rows)
        hint = findViewById(R.id.hint)
        titleView = findViewById(R.id.title)
        footer = findViewById(R.id.footer)
        findViewById<TextView>(R.id.backBtn).setOnClickListener { finish() }

        mode = intent.getStringExtra("mode") ?: "chats"
        when (mode) {
            "chats" -> {
                titleView.text = "Chats"
                hint.text = "Every chat keeps its messages and the files its runs left behind."
                loadChats()
            }
            "files" -> {
                titleView.text = "Files"
                hint.text = "Files stay for a day. The machine does not: every run gets a new one."
                loadFiles()
            }
            else -> {
                titleView.text = "Vault"
                hint.text = "The sign-ins this account keeps. The app lists them; the vault page is " +
                    "where a password is entered, so it never passes through the chat."
                loadVault()
                footer.visibility = View.VISIBLE
                footer.text = "Open the vault page"
                footer.setOnClickListener { ticket("", "Vault") }
            }
        }
    }

    private fun loading() {
        hint.text = "Loading\u2026"
    }

    private fun say(text: String) {
        hint.text = text
    }

    private fun empty(text: String) {
        val t = Ui.text(this, text, 14f, 0xFF8A8A92.toInt())
        t.setPadding(Ui.dp(this, 4f), Ui.dp(this, 10f), 0, 0)
        rows.addView(t)
    }

    private fun arrayFrom(json: JSONObject?, vararg keys: String): JSONArray? {
        if (json == null) return null
        for (k in keys) {
            val a = json.optJSONArray(k)
            if (a != null) return a
        }
        return null
    }

    private fun when_(iso: String): String {
        if (iso.isEmpty()) return ""
        return try {
            val parsed = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss", Locale.US).parse(iso.take(19))
            if (parsed == null) "" else SimpleDateFormat("MMM d \u00b7 HH:mm", Locale.US).format(Date(parsed.time))
        } catch (e: Exception) {
            ""
        }
    }

    private fun loadChats() {
        loading()
        Thread {
            try {
                val res = Api.get("/conversations", store.token)
                val json = res.json()
                val list = arrayFrom(json, "conversations")
                runOnUiThread {
                    say(if (list == null || list.length() == 0) "" else "Tap one to open it.")
                    if (list == null || list.length() == 0) {
                        empty("Nothing saved yet. The first thing you send is saved here as your first chat.")
                        return@runOnUiThread
                    }
                    for (i in 0 until list.length()) {
                        val c = list.optJSONObject(i) ?: continue
                        val id = c.optString("id")
                        val row = Ui.row(this)
                        row.addView(Ui.text(this, c.optString("title").ifEmpty { "Untitled" }, 15f, 0xFFE8E8EA.toInt()))
                        val sub = Ui.text(this, when_(c.optString("updated")), 12f, 0xFF8A8A92.toInt())
                        sub.setPadding(0, Ui.dp(this, 4f), 0, 0)
                        row.addView(sub)
                        row.setOnClickListener {
                            val i2 = Intent(this, ChatActivity::class.java)
                            i2.putExtra("conversation", id)
                            i2.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP)
                            startActivity(i2)
                            finish()
                        }
                        rows.addView(row)
                    }
                }
            } catch (e: Exception) {
                runOnUiThread { say("The chats did not load: " + (e.message ?: "")) }
            }
        }.start()
    }

    private fun loadFiles() {
        loading()
        val conv = store.conversation
        val path = if (conv.isEmpty()) "/files" else "/conversation-files?id=" + Uri.encode(conv)
        Thread {
            try {
                val res = Api.get(path, store.token)
                val json = res.json()
                val list = arrayFrom(json, "files", "items")
                runOnUiThread {
                    say("")
                    if (list == null || list.length() == 0) {
                        empty("No files yet. A run that writes one leaves it here for a day.")
                        return@runOnUiThread
                    }
                    for (i in 0 until list.length()) {
                        val f = list.optJSONObject(i) ?: continue
                        val name = f.optString("name")
                        val url = f.optString("url").let { if (it.startsWith("http")) it else Api.BASE + it }
                        val row = Ui.row(this)
                        row.addView(Ui.text(this, name, 15f, 0xFFE8E8EA.toInt()))
                        val sub = Ui.text(
                            this,
                            f.optLong("bytes").toString() + " bytes",
                            12f, 0xFF8A8A92.toInt()
                        )
                        sub.setPadding(0, Ui.dp(this, 4f), 0, 0)
                        row.addView(sub)
                        row.setOnClickListener {
                            try {
                                startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                            } catch (e: Exception) {
                                say("No app on this phone can open that file.")
                            }
                        }
                        rows.addView(row)
                    }
                }
            } catch (e: Exception) {
                runOnUiThread { say("The files did not load: " + (e.message ?: "")) }
            }
        }.start()
    }

    private fun loadVault() {
        loading()
        Thread {
            try {
                val res = Api.get("/safe", store.token)
                val json = res.json()
                val list = arrayFrom(json, "items", "safe", "logins")
                runOnUiThread {
                    say(if (list == null || list.length() == 0) "" else "Tap one to open the vault page for it.")
                    if (list == null || list.length() == 0) {
                        empty("Nothing in the vault yet. The vault page is where a sign-in is added.")
                        return@runOnUiThread
                    }
                    for (i in 0 until list.length()) {
                        val s = list.optJSONObject(i) ?: continue
                        val name = s.optString("name").ifEmpty { s.optString("label") }
                        val site = s.optString("site").ifEmpty { s.optString("label") }
                        val row = Ui.row(this)
                        row.addView(Ui.text(this, name, 15f, 0xFFE8E8EA.toInt()))
                        if (site.isNotEmpty() && site != name) {
                            val sub = Ui.text(this, site, 12f, 0xFF8A8A92.toInt())
                            sub.setPadding(0, Ui.dp(this, 4f), 0, 0)
                            row.addView(sub)
                        }
                        row.setOnClickListener { ticket(site, name) }
                        rows.addView(row)
                    }
                }
            } catch (e: Exception) {
                runOnUiThread { say("The vault did not load: " + (e.message ?: "")) }
            }
        }.start()
    }

    private fun ticket(site: String, label: String) {
        say("Opening the vault page\u2026")
        Thread {
            try {
                val body = JSONObject().put("site", site).put("label", label).put("scope", "")
                val res = Api.post("/safe-ticket", body, store.token)
                val json = res.json()
                val ticket = json?.optString("ticket").orEmpty()
                runOnUiThread {
                    if (ticket.isEmpty()) {
                        say("No vault page was opened: " + (json?.optString("error").orEmpty().ifEmpty { "HTTP " + res.code }))
                    } else {
                        say("The link stops working in " + json?.optInt("minutes", 10) + " minutes.")
                        WebScreenActivity.open(
                            this, "Vault",
                            Api.SITE + "/safe.html?t=" + Uri.encode(ticket)
                        )
                    }
                }
            } catch (e: Exception) {
                runOnUiThread { say("The vault page did not open: " + (e.message ?: "")) }
            }
        }.start()
    }
}
