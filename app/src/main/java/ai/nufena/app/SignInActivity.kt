package ai.nufena.app

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.text.InputType
import android.widget.EditText
import android.widget.TextView
import org.json.JSONObject

/**
 * The way in. Two doors: the private key that belongs to this account, which works today, and the
 * email code the worker offers when it has a sender configured. Whatever works leaves a token on
 * the device, and the next launch opens straight into the chat.
 */
class SignInActivity : Activity() {

    private lateinit var store: Store
    private lateinit var keyIn: EditText
    private lateinit var emailIn: EditText
    private lateinit var codeIn: EditText
    private lateinit var status: TextView
    private lateinit var keyBtn: TextView
    private lateinit var codeBtn: TextView
    private lateinit var signInBtn: TextView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        store = Store(this)
        if (store.token.isNotEmpty()) {
            enter()
            return
        }
        setContentView(R.layout.activity_signin)
        keyIn = findViewById(R.id.keyIn)
        emailIn = findViewById(R.id.emailIn)
        codeIn = findViewById(R.id.codeIn)
        status = findViewById(R.id.status)
        keyBtn = findViewById(R.id.keyBtn)
        codeBtn = findViewById(R.id.codeBtn)
        signInBtn = findViewById(R.id.signInBtn)

        keyBtn.setOnClickListener { withKey() }
        codeBtn.setOnClickListener { sendCode() }
        signInBtn.setOnClickListener { withCode() }
    }

    private fun enter() {
        startActivity(Intent(this, ChatActivity::class.java))
        finish()
    }

    private fun working(on: Boolean, message: String) {
        keyBtn.isEnabled = !on
        codeBtn.isEnabled = !on
        signInBtn.isEnabled = !on
        keyBtn.alpha = if (on) 0.5f else 1f
        codeBtn.alpha = if (on) 0.5f else 1f
        if (message.isNotEmpty() || on) status.text = message
    }

    private fun withKey() {
        val key = keyIn.text.toString().trim()
        if (key.isEmpty()) {
            status.text = "Paste the key from your private Nufena link."
            return
        }
        working(true, "Signing in\u2026")
        Thread {
            try {
                val res = Api.post("/owner", JSONObject().put("key", key), null)
                val json = res.json()
                val token = json?.optString("token").orEmpty()
                runOnUiThread {
                    if (res.ok && token.isNotEmpty()) {
                        store.token = token
                        store.email = json?.optString("email").orEmpty()
                        store.name = json?.optString("name").orEmpty()
                        working(false, "")
                        enter()
                    } else {
                        working(false, "")
                        status.text = "That key was not accepted. " +
                            (json?.optString("error").orEmpty().ifEmpty { "HTTP " + res.code })
                    }
                }
            } catch (e: Exception) {
                runOnUiThread {
                    working(false, "")
                    status.text = "Could not reach Nufena. " + (e.message ?: "")
                }
            }
        }.start()
    }

    private fun sendCode() {
        val email = emailIn.text.toString().trim()
        if (!email.contains("@")) {
            status.text = "Type your email address first."
            return
        }
        working(true, "Asking for a code\u2026")
        Thread {
            try {
                val res = Api.post("/email/start", JSONObject().put("email", email), null)
                val json = res.json()
                runOnUiThread {
                    working(false, "")
                    if (res.ok) {
                        codeIn.visibility = android.view.View.VISIBLE
                        signInBtn.visibility = android.view.View.VISIBLE
                        codeIn.inputType = InputType.TYPE_CLASS_NUMBER
                        status.text = "The code is on its way to $email. It works once, for ten minutes."
                        codeIn.requestFocus()
                    } else {
                        // The worker says plainly when it cannot send mail. The app repeats that
                        // instead of pretending the code is on its way.
                        status.text = "Email sign-in is not available right now: " +
                            (json?.optString("error").orEmpty().ifEmpty { "HTTP " + res.code }) +
                            "\nUse your private key above."
                    }
                }
            } catch (e: Exception) {
                runOnUiThread {
                    working(false, "")
                    status.text = "Could not reach Nufena. " + (e.message ?: "")
                }
            }
        }.start()
    }

    private fun withCode() {
        val email = emailIn.text.toString().trim()
        val code = codeIn.text.toString().replace(Regex("\\D"), "")
        if (code.length < 6) {
            status.text = "Type the six digits from the email."
            return
        }
        working(true, "Checking the code\u2026")
        Thread {
            try {
                val body = JSONObject().put("email", email).put("code", code)
                val res = Api.post("/email/verify", body, null)
                val json = res.json()
                val token = json?.optString("token").orEmpty()
                runOnUiThread {
                    if (res.ok && token.isNotEmpty()) {
                        store.token = token
                        store.email = json?.optString("email").orEmpty()
                        store.name = json?.optString("name").orEmpty()
                        working(false, "")
                        enter()
                    } else {
                        working(false, "")
                        status.text = "That code did not work. " +
                            (json?.optString("error").orEmpty().ifEmpty { "HTTP " + res.code })
                    }
                }
            } catch (e: Exception) {
                runOnUiThread {
                    working(false, "")
                    status.text = "Could not reach Nufena. " + (e.message ?: "")
                }
            }
        }.start()
    }
}
