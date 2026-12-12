package ai.nufena.app

import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Bundle
import android.text.InputType
import android.view.View
import android.view.ViewGroup
import android.view.inputmethod.EditorInfo
import android.widget.EditText
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/**
 * The chat. A run is a POST to /run whose answer arrives as server-sent events; each event is drawn
 * as it lands, the way the site draws it: the answer text, the script a run used, what it printed,
 * the files it left behind.
 */
class ChatActivity : Activity() {

    private lateinit var store: Store
    private lateinit var thread: LinearLayout
    private lateinit var scroll: ScrollView
    private lateinit var input: EditText
    private lateinit var sendBtn: TextView
    private lateinit var status: TextView

    private var busy = false
    private var codeShown = false
    private var outputShown = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        store = Store(this)
        if (store.token.isEmpty()) {
            startActivity(Intent(this, SignInActivity::class.java))
            finish()
            return
        }
        setContentView(R.layout.activity_chat)
        thread = findViewById(R.id.thread)
        scroll = findViewById(R.id.scroll)
        input = findViewById(R.id.input)
        sendBtn = findViewById(R.id.sendBtn)
        status = findViewById(R.id.status)

        input.setRawInputType(InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_SENTENCES)
        input.imeOptions = EditorInfo.IME_ACTION_SEND
        input.setOnEditorActionListener { _, actionId, _ ->
            if (actionId == EditorInfo.IME_ACTION_SEND) {
                send()
                true
            } else false
        }
        sendBtn.setOnClickListener { send() }
        findViewById<TextView>(R.id.chatsBtn).setOnClickListener { openPanel("chats") }
        findViewById<TextView>(R.id.filesBtn).setOnClickListener { openPanel("files") }
        findViewById<TextView>(R.id.menuBtn).setOnClickListener { account() }

        status.text = "Signed in"
        greet()
        whoami()

        val openConv = intent.getStringExtra("conversation")
        if (!openConv.isNullOrEmpty()) {
            store.conversation = openConv
            loadConversation(openConv)
        }
    }

    private fun openPanel(mode: String) {
        val i = Intent(this, PanelActivity::class.java)
        i.putExtra("mode", mode)
        startActivity(i)
    }

    private fun greet() {
        val mine = store.name.ifEmpty { store.email.substringBefore("@") }
        if (thread.childCount == 0) {
            val hi = Ui.text(this, if (mine.isEmpty()) "Hello" else "Hello $mine", 22f, 0xFFE8E8EA.toInt())
            hi.setTypeface(hi.typeface, android.graphics.Typeface.BOLD)
            thread.addView(hi)
            val sub = Ui.text(
                this,
                "Ask for anything: an answer, code that runs, a file at the end of it.",
                14f,
                0xFF8A8A92.toInt()
            )
            sub.setPadding(0, Ui.dp(this, 8f), 0, Ui.dp(this, 6f))
            thread.addView(sub)
        }
    }

    private fun whoami() {
        Thread {
            try {
                val res = Api.get("/whoami", store.token)
                if (res.code == 401) {
                    runOnUiThread { signOut("Your session ended. Sign in again.") }
                    return@Thread
                }
                val json = res.json() ?: return@Thread
                val account = json.optJSONObject("account")
                val name = account?.optString("name").orEmpty()
                val email = account?.optString("email").orEmpty()
                val owner = json.optBoolean("owner", false)
                runOnUiThread {
                    if (name.isNotEmpty()) store.name = name
                    if (email.isNotEmpty()) store.email = email
                    store.owner = owner
                    status.text = if (owner) "Ready \u00b7 owner" else "Ready"
                }
            } catch (e: Exception) {
                // Offline is not a session problem. The next run says what the network did.
                runOnUiThread { status.text = "Ready" }
            }
        }.start()
    }

    private fun signOut(message: String) {
        store.clearSession()
        val i = Intent(this, SignInActivity::class.java)
        i.putExtra("message", message)
        startActivity(i)
        finish()
    }

    private fun bottom() {
        scroll.post { scroll.fullScroll(View.FOCUS_DOWN) }
    }

    private fun send() {
        if (busy) return
        val text = input.text.toString().trim()
        if (text.isEmpty()) return
        input.setText("")
        busy = true
        sendBtn.isEnabled = false
        sendBtn.alpha = 0.5f
        codeShown = false
        outputShown = false

        thread.addView(Ui.bubble(this, text, true))
        val answer = Ui.bubble(this, "\u2026", false)
        thread.addView(answer)
        status.text = "Sent, waiting for the reply"
        bottom()

        val body = JSONObject().put("request", text).put("conversation", store.conversation)
        Thread {
            try {
                Api.stream("/run", body, store.token) { event, data ->
                    runOnUiThread { draw(event, data, answer) }
                }
                runOnUiThread { finishRun() }
            } catch (e: Api.ApiException) {
                runOnUiThread { failed(e.message ?: "That did not finish.", answer) }
            } catch (e: Exception) {
                runOnUiThread { failed(networkWords(e), answer) }
            }
        }.start()
    }

    private fun networkWords(e: Exception): String {
        val m = (e.message ?: "").lowercase()
        return if (m.contains("unknownhost") || m.contains("unable to resolve")) {
            "Stopped: no connection to the server."
        } else if (m.contains("timeout") || m.contains("timed out")) {
            "Stopped: the server did not answer in time."
        } else {
            "Stopped: " + (e.message ?: "an unknown error happened")
        }
    }

    private fun finishRun() {
        busy = false
        sendBtn.isEnabled = true
        sendBtn.alpha = 1f
        if (status.text.startsWith("Sent") || status.text.startsWith("Working") ||
            status.text.startsWith("Planning")
        ) {
            status.text = "Ready"
        }
        bottom()
    }

    private fun failed(reason: String, answer: TextView) {
        if (answer.text == "\u2026") answer.text = ""
        val t = Ui.text(this, reason, 13.5f, 0xFFFF6B5E.toInt())
        t.setPadding(0, Ui.dp(this, 8f), 0, 0)
        thread.addView(t)
        status.text = "Ready"
        finishRun()
    }

    private fun draw(event: String, data: JSONObject, answer: TextView) {
        when (event) {
            "conversation" -> {
                val id = data.optString("id")
                if (id.isNotEmpty()) store.conversation = id
            }

            "status" -> {
                val m = data.optString("message")
                if (m.isNotEmpty()) status.text = "Working \u00b7 $m"
            }

            "plan" -> status.text = "Working \u00b7 planning"

            "step" -> {
                val title = data.optString("title")
                if (title.isNotEmpty()) status.text = "Working \u00b7 $title"
                val code = data.optString("code")
                if (code.isNotEmpty() && !codeShown) {
                    codeShown = true
                    thread.addView(Ui.codeBlock(this, code))
                    bottom()
                }
                val out = data.optString("output")
                if (out.isNotEmpty() && !outputShown) {
                    outputShown = true
                    val head = Ui.text(this, "Output", 11.5f, 0xFF8A8A92.toInt())
                    head.setPadding(0, Ui.dp(this, 10f), 0, Ui.dp(this, 4f))
                    thread.addView(head)
                    val t = Ui.codeBlock(this, out.trimEnd())
                    t.setTextColor(0xFFB9D9B0.toInt())
                    thread.addView(t)
                    bottom()
                }
            }

            "answer" -> {
                val text = data.optString("text")
                if (text.isNotEmpty()) {
                    answer.text = text
                    answer.setTextColor(0xFFE8E8EA.toInt())
                    bottom()
                }
            }

            "files" -> showFiles(data.optJSONArray("files"))

            "notice" -> {
                val t = Ui.text(this, data.optString("text"), 12.5f, 0xFF8A8A92.toInt())
                t.setPadding(0, Ui.dp(this, 8f), 0, 0)
                thread.addView(t)
                bottom()
            }

            "failed" -> {
                val t = Ui.text(
                    this,
                    data.optString("reason").ifEmpty { "That did not finish. Try again." },
                    13.5f, 0xFFFF6B5E.toInt()
                )
                t.setPadding(0, Ui.dp(this, 8f), 0, 0)
                thread.addView(t)
                bottom()
            }

            "metrics" -> {
                val calls = data.optInt("llmCalls")
                val runs = data.optInt("sandboxRuns")
                val secs = data.optInt("seconds")
                status.text = "$calls model calls \u00b7 $runs runs \u00b7 $secs s"
            }

            "vault" -> {
                val chip = Ui.chip(this, "Open the vault page")
                chip.setOnClickListener { openPanel("vault") }
                thread.addView(chip)
                bottom()
            }

            "live", "reset" -> {
                val chip = Ui.chip(this, "Open the machine screen")
                chip.setOnClickListener { machine() }
                thread.addView(chip)
                bottom()
            }
        }
    }

    private fun showFiles(files: JSONArray?) {
        if (files == null) return
        for (i in 0 until files.length()) {
            val f = files.optJSONObject(i) ?: continue
            val name = f.optString("name")
            val bytes = f.optLong("bytes")
            val url = resolve(f.optString("url"))
            if (f.optBoolean("image")) {
                val img = ImageView(this)
                val lp = LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT
                )
                lp.topMargin = Ui.dp(this, 10f)
                img.layoutParams = lp
                img.adjustViewBounds = true
                thread.addView(img)
                loadImage(url, img)
                continue
            }
            val row = Ui.row(this)
            val t = Ui.text(this, name, 14f, 0xFFE8E8EA.toInt())
            row.addView(t)
            val sub = Ui.text(this, "$bytes bytes, kept for a day", 12f, 0xFF8A8A92.toInt())
            sub.setPadding(0, Ui.dp(this, 4f), 0, 0)
            row.addView(sub)
            row.setOnClickListener { openExternally(url) }
            thread.addView(row)
        }
        bottom()
    }

    private fun resolve(url: String): String = if (url.startsWith("http")) url else Api.BASE + url

    private fun openExternally(url: String) {
        try {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
        } catch (e: Exception) {
            status.text = "No app on this phone can open that file."
        }
    }

    private fun loadImage(url: String, into: ImageView) {
        Thread {
            try {
                val c = URL(url).openConnection() as HttpURLConnection
                c.connectTimeout = 20000
                c.readTimeout = 30000
                c.setRequestProperty("user-agent", "NufenaAndroid/2.0.0")
                if (store.token.isNotEmpty()) {
                    c.setRequestProperty("authorization", "Bearer " + store.token)
                }
                val bmp: Bitmap? = c.inputStream.use { BitmapFactory.decodeStream(it) }
                c.disconnect()
                if (bmp != null) runOnUiThread { into.setImageBitmap(bmp) }
            } catch (e: Exception) {
                // A picture that will not load leaves the message alone; the run still answered.
            }
        }.start()
    }

    private fun machine() {
        status.text = "Asking for the machine link\u2026"
        Thread {
            try {
                val res = Api.post("/api/machine/viewlink", JSONObject(), store.token)
                val json = res.json()
                val path = json?.optString("url").orEmpty()
                runOnUiThread {
                    status.text = "Ready"
                    if (path.isEmpty()) {
                        status.text = "The machine link was refused. Only the account that owns it may open it."
                    } else {
                        WebScreenActivity.open(this, "Machine", resolve(path))
                    }
                }
            } catch (e: Exception) {
                runOnUiThread {
                    status.text = "Ready"
                    status.text = "The machine link did not work: " + (e.message ?: "")
                }
            }
        }.start()
    }

    private fun account() {
        val who = store.name.ifEmpty { store.email.ifEmpty { "Signed in" } }
        val detail = buildString {
            append(who)
            if (store.email.isNotEmpty() && store.email != who) append("\n").append(store.email)
            append("\n\n")
            append(if (store.owner) "This account owns the machine." else "This account does not own the machine.")
        }
        val items = arrayOf("New chat", "Chats", "Files", "Vault", "Machine screen", "Sign out", "Close")
        AlertDialog.Builder(this)
            .setTitle("Account")
            .setMessage(detail)
            .setItems(items) { _, which ->
                when (which) {
                    0 -> {
                        store.conversation = ""
                        thread.removeAllViews()
                        greet()
                        status.text = "Ready"
                    }
                    1 -> openPanel("chats")
                    2 -> openPanel("files")
                    3 -> openPanel("vault")
                    4 -> machine()
                    5 -> signOut("Signed out.")
                }
            }
            .show()
    }

    private fun loadConversation(id: String) {
        status.text = "Opening the chat\u2026"
        Thread {
            try {
                val res = Api.get("/conversation?id=" + Uri.encode(id), store.token)
                val json = res.json()
                val doc = json?.optJSONObject("conversation")
                val msgs = doc?.optJSONArray("msgs")
                runOnUiThread {
                    status.text = "Ready"
                    if (msgs == null) return@runOnUiThread
                    thread.removeAllViews()
                    for (i in 0 until msgs.length()) {
                        val m = msgs.optJSONObject(i) ?: continue
                        val role = m.optString("role")
                        if (role == "user") {
                            thread.addView(Ui.bubble(this, m.optString("text"), true))
                        } else {
                            val text = m.optString("text")
                            if (text.isNotEmpty()) thread.addView(Ui.bubble(this, text, false))
                            val steps = m.optJSONArray("steps")
                            if (steps != null && steps.length() > 0) {
                                val last = steps.optJSONObject(steps.length() - 1)
                                val code = last?.optString("code").orEmpty()
                                if (code.isNotEmpty()) thread.addView(Ui.codeBlock(this, code))
                                val out = last?.optString("output").orEmpty()
                                if (out.isNotEmpty()) {
                                    val t = Ui.codeBlock(this, out.trimEnd())
                                    t.setTextColor(0xFFB9D9B0.toInt())
                                    thread.addView(t)
                                }
                            }
                        }
                    }
                    bottom()
                }
            } catch (e: Exception) {
                runOnUiThread { status.text = "That chat did not open." }
            }
        }.start()
    }
}
