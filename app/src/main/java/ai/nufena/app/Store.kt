package ai.nufena.app

import android.content.Context

/**
 * The session on this device. The token is the credential the worker issued, and it is the only
 * thing that has to survive a restart for the app to come back signed in. It never leaves the
 * device except as the Authorization header on the worker's own requests.
 */
class Store(ctx: Context) {
    private val p = ctx.applicationContext.getSharedPreferences("nufena", Context.MODE_PRIVATE)

    var token: String
        get() = p.getString("token", "").orEmpty()
        set(v) = p.edit().putString("token", v).apply()

    var email: String
        get() = p.getString("email", "").orEmpty()
        set(v) = p.edit().putString("email", v).apply()

    var name: String
        get() = p.getString("name", "").orEmpty()
        set(v) = p.edit().putString("name", v).apply()

    var conversation: String
        get() = p.getString("conversation", "").orEmpty()
        set(v) = p.edit().putString("conversation", v).apply()

    var owner: Boolean
        get() = p.getBoolean("owner", false)
        set(v) = p.edit().putBoolean("owner", v).apply()

    fun clearSession() {
        p.edit().remove("token").remove("email").remove("name").remove("owner").apply()
    }
}
